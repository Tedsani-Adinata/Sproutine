// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SRC_ROOT = path.join(ROOT, "src");
const BACKEND_SRC_ROOT = path.join(ROOT, "backend", "src");

const EXPLICIT_COMPOSITION_ROOTS: ReadonlySet<string> = new Set([
  "src/composition/SproutineProvider.tsx",
  "src/composition/download.ts",
  "src/composition/garden-card.ts",
  "src/composition/public-garden.ts",
  "src/composition/reminders.ts",
]);

function collectFiles(dir: string, extensions: readonly string[]): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(full, extensions));
    } else if (extensions.some((ext) => full.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function relFromRoot(filePath: string): string {
  return toPosix(path.relative(ROOT, filePath));
}

function isTestFile(posixPath: string): boolean {
  return /\.test\.tsx?$/.test(posixPath);
}

function isDomainFile(posixPath: string): boolean {
  return posixPath.startsWith("src/domain/");
}

function isApplicationFile(posixPath: string): boolean {
  return posixPath.startsWith("src/application/");
}

function isAdapterFile(posixPath: string): boolean {
  return posixPath.startsWith("src/infrastructure/");
}

function isUiFile(posixPath: string, compositionRoots: ReadonlySet<string>): boolean {
  return (
    (posixPath.startsWith("src/presentation/") || posixPath.startsWith("src/app/")) &&
    !compositionRoots.has(posixPath)
  );
}

type ResolvedModule =
  | { kind: "internal"; file: string }
  | { kind: "unresolved"; target: string }
  | { kind: "external"; specifier: string };

function resolveModuleSpecifier(
  fromFile: string,
  specifier: string,
  files: ReadonlyMap<string, string>,
): ResolvedModule {
  let base: string;
  if (specifier.startsWith("@/")) {
    base = path.posix.normalize(`src/${specifier.slice(2)}`);
  } else if (specifier.startsWith(".")) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
  } else {
    return { kind: "external", specifier };
  }

  const strippedExt = base.replace(/\.(?:[cm]?js|jsx)$/, "");
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.cts`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    ...(strippedExt !== base
      ? [`${strippedExt}.ts`, `${strippedExt}.tsx`, `${strippedExt}.mts`]
      : []),
  ];

  for (const candidate of candidates) {
    if (files.has(candidate)) {
      return { kind: "internal", file: candidate };
    }
  }

  return { kind: "unresolved", target: base };
}

type ParsedImport =
  | {
      kind: "named";
      importedName: string;
      localName: string;
      specifier: string;
      resolved: ResolvedModule;
    }
  | {
      kind: "default";
      localName: string;
      specifier: string;
      resolved: ResolvedModule;
    }
  | {
      kind: "namespace";
      localName: string;
      specifier: string;
      resolved: ResolvedModule;
    }
  | {
      kind: "side_effect" | "dynamic";
      specifier: string;
      resolved: ResolvedModule;
    };

type LocalBinding =
  | { kind: "imported"; targetFile: string; importedName: string }
  | { kind: "alias"; targetLocalName: string }
  | { kind: "namespace_member"; targetLocalName: string; propertyName: string }
  | { kind: "local_definition" };

type ExportEntry =
  | { kind: "reexport"; targetFile: string; importedName: string; specifier: string }
  | { kind: "namespace_reexport"; targetFile: string; specifier: string }
  | { kind: "local_ref"; localName: string }
  | { kind: "local_def" };

interface ParsedModule {
  file: string;
  imports: ParsedImport[];
  directSpecifiers: Array<{ specifier: string; resolved: ResolvedModule }>;
  localBindings: Map<string, LocalBinding>;
  namedExports: Map<string, ExportEntry>;
  starExports: Array<{ targetFile: string; specifier: string }>;
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (true) {
    if (ts.isParenthesizedExpression(current)) {
      current = current.expression;
    } else if (
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isNonNullExpression(current)
    ) {
      current = current.expression;
    } else {
      return current;
    }
  }
}

function hasExportModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword));
}

function hasDefaultModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(modifiers?.some((mod) => mod.kind === ts.SyntaxKind.DefaultKeyword));
}

function parseModule(
  file: string,
  source: string,
  files: ReadonlyMap<string, string>,
): ParsedModule {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const imports: ParsedImport[] = [];
  const directSpecifiers: Array<{ specifier: string; resolved: ResolvedModule }> = [];
  const localBindings = new Map<string, LocalBinding>();
  const namedExports = new Map<string, ExportEntry>();
  const starExports: Array<{ targetFile: string; specifier: string }> = [];

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const specifier = stmt.moduleSpecifier.text;
      const resolved = resolveModuleSpecifier(file, specifier, files);
      directSpecifiers.push({ specifier, resolved });

      const clause = stmt.importClause;
      if (!clause) {
        imports.push({ kind: "side_effect", specifier, resolved });
        continue;
      }

      if (clause.name) {
        const localName = clause.name.text;
        imports.push({ kind: "default", localName, specifier, resolved });
        if (resolved.kind === "internal") {
          localBindings.set(localName, {
            kind: "imported",
            targetFile: resolved.file,
            importedName: "default",
          });
        }
      }

      if (clause.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) {
          const localName = clause.namedBindings.name.text;
          imports.push({ kind: "namespace", localName, specifier, resolved });
          if (resolved.kind === "internal") {
            localBindings.set(localName, {
              kind: "imported",
              targetFile: resolved.file,
              importedName: "*",
            });
          }
        } else if (ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) {
            const importedName = el.propertyName ? el.propertyName.text : el.name.text;
            const localName = el.name.text;
            imports.push({
              kind: "named",
              importedName,
              localName,
              specifier,
              resolved,
            });
            if (resolved.kind === "internal") {
              localBindings.set(localName, {
                kind: "imported",
                targetFile: resolved.file,
                importedName,
              });
            }
          }
        }
      }
      continue;
    }

    if (ts.isExportDeclaration(stmt)) {
      if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const specifier = stmt.moduleSpecifier.text;
        const resolved = resolveModuleSpecifier(file, specifier, files);
        directSpecifiers.push({ specifier, resolved });

        if (!stmt.exportClause) {
          if (resolved.kind === "internal") {
            starExports.push({ targetFile: resolved.file, specifier });
          }
        } else if (ts.isNamespaceExport(stmt.exportClause)) {
          if (resolved.kind === "internal") {
            namedExports.set(stmt.exportClause.name.text, {
              kind: "namespace_reexport",
              targetFile: resolved.file,
              specifier,
            });
          }
        } else if (ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            const importedName = el.propertyName ? el.propertyName.text : el.name.text;
            const exportedName = el.name.text;
            if (resolved.kind === "internal") {
              namedExports.set(exportedName, {
                kind: "reexport",
                targetFile: resolved.file,
                importedName,
                specifier,
              });
            }
          }
        }
      } else if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          const localName = el.propertyName ? el.propertyName.text : el.name.text;
          const exportedName = el.name.text;
          namedExports.set(exportedName, { kind: "local_ref", localName });
        }
      }
      continue;
    }

    if (ts.isExportAssignment(stmt)) {
      const expr = unwrapExpression(stmt.expression);
      if (ts.isIdentifier(expr)) {
        namedExports.set("default", { kind: "local_ref", localName: expr.text });
      } else if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression)
      ) {
        const syntheticLocal = `__default_member_${stmt.pos}`;
        localBindings.set(syntheticLocal, {
          kind: "namespace_member",
          targetLocalName: expr.expression.text,
          propertyName: expr.name.text,
        });
        namedExports.set("default", { kind: "local_ref", localName: syntheticLocal });
      } else {
        namedExports.set("default", { kind: "local_def" });
      }
      continue;
    }

    if (ts.isVariableStatement(stmt)) {
      const exported = hasExportModifier(stmt);
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        let binding: LocalBinding = { kind: "local_definition" };

        if (decl.initializer) {
          const unwrapped = unwrapExpression(decl.initializer);
          if (ts.isIdentifier(unwrapped)) {
            binding = { kind: "alias", targetLocalName: unwrapped.text };
          } else if (
            ts.isPropertyAccessExpression(unwrapped) &&
            ts.isIdentifier(unwrapped.expression)
          ) {
            binding = {
              kind: "namespace_member",
              targetLocalName: unwrapped.expression.text,
              propertyName: unwrapped.name.text,
            };
          }
        }

        localBindings.set(name, binding);
        if (exported) {
          namedExports.set(
            name,
            binding.kind === "local_definition"
              ? { kind: "local_def" }
              : { kind: "local_ref", localName: name },
          );
        }
      }
      continue;
    }

    if (
      ts.isFunctionDeclaration(stmt) ||
      ts.isClassDeclaration(stmt) ||
      ts.isInterfaceDeclaration(stmt) ||
      ts.isTypeAliasDeclaration(stmt) ||
      ts.isEnumDeclaration(stmt)
    ) {
      const exported = hasExportModifier(stmt);
      const isDefault = hasDefaultModifier(stmt);
      if (stmt.name) {
        localBindings.set(stmt.name.text, { kind: "local_definition" });
        if (exported && !isDefault) {
          namedExports.set(stmt.name.text, { kind: "local_def" });
        }
      }
      if (exported && isDefault) {
        namedExports.set("default", { kind: "local_def" });
      }
    }
  }

  const visitDynamic = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const firstArg = node.arguments[0];
      if (firstArg && ts.isStringLiteral(firstArg)) {
        const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        const isRequire =
          ts.isIdentifier(node.expression) && node.expression.text === "require";
        if (isDynamicImport || isRequire) {
          const specifier = firstArg.text;
          const resolved = resolveModuleSpecifier(file, specifier, files);
          directSpecifiers.push({ specifier, resolved });
          imports.push({ kind: "dynamic", specifier, resolved });
        }
      }
    }
    ts.forEachChild(node, visitDynamic);
  };
  visitDynamic(sf);

  return {
    file,
    imports,
    directSpecifiers,
    localBindings,
    namedExports,
    starExports,
  };
}

interface ExportOrigin {
  originFile: string;
  exportName: string;
  chain: string[];
}

interface BoundaryViolation {
  file: string;
  kind:
    | "domain-dependency"
    | "application-dependency"
    | "direct-adapter-import"
    | "reexported-adapter-import";
  specifier: string;
  detail: string;
}

function createModuleAnalyzer(files: ReadonlyMap<string, string>) {
  const parsedCache = new Map<string, ParsedModule>();

  function getParsed(file: string): ParsedModule | null {
    const cached = parsedCache.get(file);
    if (cached) return cached;
    const source = files.get(file);
    if (source === undefined) return null;
    const parsed = parseModule(file, source, files);
    parsedCache.set(file, parsed);
    return parsed;
  }

  function resolveLocalBinding(
    parsed: ParsedModule,
    localName: string,
    localVisited: Set<string>,
  ): { kind: "imported"; targetFile: string; importedName: string } | { kind: "local" } {
    if (localVisited.has(localName)) {
      return { kind: "local" };
    }
    localVisited.add(localName);

    const binding = parsed.localBindings.get(localName);
    if (!binding || binding.kind === "local_definition") {
      return { kind: "local" };
    }
    if (binding.kind === "imported") {
      return {
        kind: "imported",
        targetFile: binding.targetFile,
        importedName: binding.importedName,
      };
    }
    if (binding.kind === "alias") {
      return resolveLocalBinding(parsed, binding.targetLocalName, localVisited);
    }

    const nsResolved = resolveLocalBinding(parsed, binding.targetLocalName, localVisited);
    if (nsResolved.kind === "imported" && nsResolved.importedName === "*") {
      return {
        kind: "imported",
        targetFile: nsResolved.targetFile,
        importedName: binding.propertyName,
      };
    }
    return { kind: "local" };
  }

  function resolveExportOrigins(
    file: string,
    exportName: string,
    visited: Set<string> = new Set(),
  ): ExportOrigin[] {
    const visitKey = `${file}::${exportName}`;
    if (visited.has(visitKey)) {
      return [];
    }
    visited.add(visitKey);

    if (isAdapterFile(file)) {
      return [{ originFile: file, exportName, chain: [visitKey] }];
    }

    const parsed = getParsed(file);
    if (!parsed) {
      return [];
    }

    if (exportName === "*") {
      const results: ExportOrigin[] = [];
      for (const name of parsed.namedExports.keys()) {
        for (const origin of resolveExportOrigins(file, name, new Set(visited))) {
          results.push({
            ...origin,
            chain: [visitKey, ...origin.chain],
          });
        }
      }
      for (const star of parsed.starExports) {
        for (const origin of resolveExportOrigins(
          star.targetFile,
          "*",
          new Set(visited),
        )) {
          results.push({
            ...origin,
            chain: [visitKey, ...origin.chain],
          });
        }
      }
      return results;
    }

    const explicit = parsed.namedExports.get(exportName);
    if (explicit) {
      if (explicit.kind === "local_def") {
        return [{ originFile: file, exportName, chain: [visitKey] }];
      }
      if (explicit.kind === "reexport") {
        return resolveExportOrigins(
          explicit.targetFile,
          explicit.importedName,
          visited,
        ).map((origin) => ({
          ...origin,
          chain: [visitKey, ...origin.chain],
        }));
      }
      if (explicit.kind === "namespace_reexport") {
        return resolveExportOrigins(explicit.targetFile, "*", visited).map((origin) => ({
          ...origin,
          chain: [visitKey, ...origin.chain],
        }));
      }
      const localTarget = resolveLocalBinding(parsed, explicit.localName, new Set());
      if (localTarget.kind === "local") {
        return [{ originFile: file, exportName, chain: [visitKey] }];
      }
      return resolveExportOrigins(
        localTarget.targetFile,
        localTarget.importedName,
        visited,
      ).map((origin) => ({
        ...origin,
        chain: [visitKey, ...origin.chain],
      }));
    }

    if (exportName !== "default") {
      const results: ExportOrigin[] = [];
      for (const star of parsed.starExports) {
        for (const origin of resolveExportOrigins(
          star.targetFile,
          exportName,
          new Set(visited),
        )) {
          results.push({
            ...origin,
            chain: [visitKey, ...origin.chain],
          });
        }
      }
      return results;
    }

    return [];
  }

  return { getParsed, resolveExportOrigins };
}

function checkFrontendArchitectureBoundaries(
  files: ReadonlyMap<string, string>,
  compositionRoots: ReadonlySet<string> = EXPLICIT_COMPOSITION_ROOTS,
): BoundaryViolation[] {
  const analyzer = createModuleAnalyzer(files);
  const violations: BoundaryViolation[] = [];

  for (const file of files.keys()) {
    if (isTestFile(file)) continue;
    const parsed = analyzer.getParsed(file);
    if (!parsed) continue;

    // 1. Domain purity
    if (isDomainFile(file)) {
      for (const { specifier, resolved } of parsed.directSpecifiers) {
        const allowed =
          (resolved.kind === "internal" &&
            (isDomainFile(resolved.file) || resolved.file === "src/shared/date.ts")) ||
          (resolved.kind === "external" && resolved.specifier === "zod");
        if (!allowed) {
          violations.push({
            file,
            kind: "domain-dependency",
            specifier,
            detail: `Domain file cannot depend on "${specifier}"`,
          });
        }
      }
      continue;
    }

    // 2. Application purity
    if (isApplicationFile(file)) {
      for (const { specifier, resolved } of parsed.directSpecifiers) {
        const allowed =
          (resolved.kind === "internal" &&
            (isApplicationFile(resolved.file) ||
              isDomainFile(resolved.file) ||
              resolved.file === "src/shared/date.ts")) ||
          (resolved.kind === "external" && resolved.specifier === "zod");
        if (!allowed) {
          violations.push({
            file,
            kind: "application-dependency",
            specifier,
            detail: `Application file cannot depend on "${specifier}"`,
          });
        }
      }
      continue;
    }

    // 3. Explicit composition root gate: only adapters and allowlisted composition roots may import adapters directly
    const mayWireAdapters = isAdapterFile(file) || compositionRoots.has(file);
    if (!mayWireAdapters) {
      for (const { specifier, resolved } of parsed.directSpecifiers) {
        const target =
          resolved.kind === "internal"
            ? resolved.file
            : resolved.kind === "unresolved"
              ? resolved.target
              : "";
        if (target && isAdapterFile(target)) {
          violations.push({
            file,
            kind: "direct-adapter-import",
            specifier,
            detail: `Non-composition-root file cannot import adapter "${target}" directly`,
          });
        }
      }
    }

    // 4. UI re-export origin check: UI cannot access adapter symbols even via facade re-exports or multi-hop barrels
    if (isUiFile(file, compositionRoots)) {
      for (const imp of parsed.imports) {
        if (imp.resolved.kind !== "internal") continue;
        if (isAdapterFile(imp.resolved.file)) continue; // already reported by Rule 3

        let exportName: string | null = null;
        if (imp.kind === "named") exportName = imp.importedName;
        else if (imp.kind === "default") exportName = "default";
        else if (imp.kind === "namespace") exportName = "*";
        if (!exportName) continue;

        const origins = analyzer.resolveExportOrigins(imp.resolved.file, exportName);
        for (const origin of origins) {
          if (isAdapterFile(origin.originFile)) {
            violations.push({
              file,
              kind: "reexported-adapter-import",
              specifier: imp.specifier,
              detail: `UI imports adapter symbol via re-export chain: ${origin.chain.join(" -> ")}`,
            });
          }
        }
      }

      for (const [exportedName, entry] of parsed.namedExports.entries()) {
        if (entry.kind === "reexport" || entry.kind === "namespace_reexport") {
          const targetExport = entry.kind === "reexport" ? entry.importedName : "*";
          const origins = analyzer.resolveExportOrigins(entry.targetFile, targetExport);
          for (const origin of origins) {
            if (isAdapterFile(origin.originFile)) {
              violations.push({
                file,
                kind: "reexported-adapter-import",
                specifier: entry.specifier,
                detail: `UI re-exports adapter symbol "${exportedName}" via: ${origin.chain.join(" -> ")}`,
              });
            }
          }
        }
      }
      for (const star of parsed.starExports) {
        const origins = analyzer.resolveExportOrigins(star.targetFile, "*");
        for (const origin of origins) {
          if (isAdapterFile(origin.originFile)) {
            violations.push({
              file,
              kind: "reexported-adapter-import",
              specifier: star.specifier,
              detail: `UI wildcard re-exports adapter symbol via: ${origin.chain.join(" -> ")}`,
            });
          }
        }
      }
    }
  }

  return violations;
}

function loadRealFrontendFiles(): Map<string, string> {
  const allFiles = collectFiles(SRC_ROOT, [".ts", ".tsx"]);
  const map = new Map<string, string>();
  for (const full of allFiles) {
    map.set(relFromRoot(full), readFileSync(full, "utf8"));
  }
  return map;
}

function stripRustCommentsAndStrings(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    if (source[i] === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (source[i] === "/" && source[i + 1] === "*") {
      i += 2;
      let depth = 1;
      while (i < source.length - 1 && depth > 0) {
        if (source[i] === "/" && source[i + 1] === "*") {
          depth += 1;
          i += 2;
        } else if (source[i] === "*" && source[i + 1] === "/") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      out += " ";
      continue;
    }
    if (source[i] === '"') {
      i += 1;
      while (i < source.length) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      out += " ";
      continue;
    }
    out += source[i];
    i += 1;
  }
  return out;
}

function hasRustToken(code: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`).test(code);
}

describe("Clean Architecture dependency boundaries (real repository)", () => {
  it("enforces domain, application, explicit composition roots, and UI re-export adapter boundaries across src/", () => {
    const files = loadRealFrontendFiles();
    const violations = checkFrontendArchitectureBoundaries(files);
    expect(violations).toEqual([]);
  });

  it("keeps ShareGardenSection free of direct fetch, Reminder UI free of direct localStorage, and LocalStorageHabitStore free of habit rules", () => {
    const shareSection = readFileSync(
      path.join(SRC_ROOT, "presentation", "features", "share", "ShareGardenSection.tsx"),
      "utf8",
    );
    expect(/\bfetch\s*\(/.test(shareSection)).toBe(false);

    for (const file of [
      path.join(
        SRC_ROOT,
        "presentation",
        "features",
        "reminders",
        "ReminderSettingsSection.tsx",
      ),
      path.join(SRC_ROOT, "presentation", "features", "reminders", "ReminderWatcher.tsx"),
    ]) {
      const source = readFileSync(file, "utf8");
      expect(/\blocalStorage\b/.test(source)).toBe(false);
      expect(/\bNotification\b/.test(source)).toBe(false);
    }

    const files = loadRealFrontendFiles();
    const analyzer = createModuleAnalyzer(files);
    const localRepo = analyzer.getParsed(
      "src/infrastructure/storage/local-repository.ts",
    );
    expect(localRepo).not.toBeNull();
    const targets = (localRepo?.directSpecifiers ?? [])
      .filter((entry) => entry.resolved.kind === "internal")
      .map((entry) => (entry.resolved as { kind: "internal"; file: string }).file);
    expect(targets).not.toContain("src/domain/habits.ts");
    expect(targets).not.toContain("src/domain/schedule.ts");
    expect(targets).not.toContain("src/domain/unlocks.ts");
  });

  it("prevents Rust domain and application modules from depending on SQLx, Axum, adapters, or composition state", () => {
    const forbiddenInCore = [
      "sqlx",
      "axum",
      "axum_extra",
      "tower",
      "tower_http",
      "argon2",
      "sha2",
      "crate::infrastructure",
      "crate::routes",
      "crate::state",
      "crate::auth",
      "crate::error",
      "crate::config",
      "crate::rate_limit",
      "crate::models",
      "super::super",
    ];

    const domainFiles = collectFiles(path.join(BACKEND_SRC_ROOT, "domain"), [".rs"]);
    expect(domainFiles.length).toBeGreaterThan(0);
    for (const file of domainFiles) {
      const code = stripRustCommentsAndStrings(readFileSync(file, "utf8"));
      for (const token of [...forbiddenInCore, "crate::application"]) {
        expect(
          hasRustToken(code, token),
          `${relFromRoot(file)} must not reference "${token}"`,
        ).toBe(false);
      }
    }

    const appFiles = collectFiles(path.join(BACKEND_SRC_ROOT, "application"), [".rs"]);
    expect(appFiles.length).toBeGreaterThan(0);
    for (const file of appFiles) {
      const code = stripRustCommentsAndStrings(readFileSync(file, "utf8"));
      for (const token of forbiddenInCore) {
        expect(
          hasRustToken(code, token),
          `${relFromRoot(file)} must not reference "${token}"`,
        ).toBe(false);
      }
    }

    const accountRepoCode = stripRustCommentsAndStrings(
      readFileSync(path.join(BACKEND_SRC_ROOT, "infrastructure", "account.rs"), "utf8"),
    );
    expect(hasRustToken(accountRepoCode, "generate_session_token")).toBe(false);
    expect(hasRustToken(accountRepoCode, "hash_session_token")).toBe(false);
  });
});

describe("Architecture boundary analyzer (re-export & composition root rules)", () => {
  it("rejects UI importing an adapter directly via alias or relative path", () => {
    const files = new Map<string, string>([
      ["src/infrastructure/browser/reminders.ts", "export function loadReminder() {}"],
      [
        "src/presentation/features/reminders/WidgetA.tsx",
        'import { loadReminder } from "@/infrastructure/browser/reminders"; export const a = loadReminder;',
      ],
      [
        "src/presentation/features/reminders/WidgetB.tsx",
        'import { loadReminder } from "../../../infrastructure/browser/reminders"; export const b = loadReminder;',
      ],
    ]);

    const violations = checkFrontendArchitectureBoundaries(files);
    expect(violations.map((v) => `${v.file}:${v.kind}`)).toEqual([
      "src/presentation/features/reminders/WidgetA.tsx:direct-adapter-import",
      "src/presentation/features/reminders/WidgetB.tsx:direct-adapter-import",
    ]);
  });

  it("rejects UI importing an adapter function disguised through a facade re-export (named, aliased, export *, and local pass-through)", () => {
    const files = new Map<string, string>([
      [
        "src/infrastructure/browser/reminders.ts",
        "export function loadReminder() {} export function saveReminder() {}",
      ],
      [
        "src/composition/reminders.ts",
        [
          'import { saveReminder } from "@/infrastructure/browser/reminders";',
          'export { loadReminder as readReminder } from "@/infrastructure/browser/reminders";',
          "export const persistReminder = saveReminder;",
        ].join("\n"),
      ],
      [
        "src/composition/public-garden.ts",
        'export * from "@/infrastructure/browser/reminders";',
      ],
      [
        "src/presentation/features/reminders/NamedLeak.tsx",
        'import { readReminder, persistReminder } from "@/composition/reminders"; export const x = [readReminder, persistReminder];',
      ],
      [
        "src/presentation/features/reminders/StarLeak.tsx",
        'import { loadReminder } from "@/composition/public-garden"; export const y = loadReminder;',
      ],
    ]);

    const violations = checkFrontendArchitectureBoundaries(files);
    expect(violations).toHaveLength(3);
    expect(violations.every((v) => v.kind === "reexported-adapter-import")).toBe(true);
    expect(violations.map((v) => v.file)).toEqual([
      "src/presentation/features/reminders/NamedLeak.tsx",
      "src/presentation/features/reminders/NamedLeak.tsx",
      "src/presentation/features/reminders/StarLeak.tsx",
    ]);
  });

  it("detects adapter re-exports across multiple intermediate barrel files", () => {
    const files = new Map<string, string>([
      ["src/infrastructure/browser/reminders.ts", "export function loadReminder() {}"],
      [
        "src/composition/reminders.ts",
        'export { loadReminder as stepOne } from "../infrastructure/browser/reminders";',
      ],
      [
        "src/presentation/features/reminders/hop1.ts",
        'export { stepOne as stepTwo } from "@/composition/reminders";',
      ],
      ["src/presentation/features/reminders/hop2.ts", 'export * from "./hop1";'],
      [
        "src/presentation/features/reminders/Consumer.tsx",
        'import { stepTwo } from "./hop2"; export const x = stepTwo;',
      ],
    ]);

    const violations = checkFrontendArchitectureBoundaries(files);
    const consumerViolations = violations.filter(
      (v) => v.file === "src/presentation/features/reminders/Consumer.tsx",
    );
    expect(consumerViolations).toHaveLength(1);
    expect(consumerViolations[0]?.kind).toBe("reexported-adapter-import");
    expect(consumerViolations[0]?.detail).toContain(
      "src/infrastructure/browser/reminders.ts::loadReminder",
    );
  });

  it("allows UI to import application contracts and use cases", () => {
    const files = new Map<string, string>([
      [
        "src/application/ports/reminders.ts",
        "export interface ReminderStore { load(): void; }",
      ],
      [
        "src/application/reminders.ts",
        'import type { ReminderStore } from "./ports/reminders"; export function runReminder(s: ReminderStore) { s.load(); }',
      ],
      [
        "src/presentation/features/reminders/Settings.tsx",
        [
          'import type { ReminderStore } from "@/application/ports/reminders";',
          'import { runReminder } from "@/application/reminders";',
          "export function useIt(s: ReminderStore) { runReminder(s); }",
        ].join("\n"),
      ],
    ]);

    expect(checkFrontendArchitectureBoundaries(files)).toEqual([]);
  });

  it("allows an explicit composition root to wire an adapter to a use case, while rejecting unlisted modules", () => {
    const allowedFiles = new Map<string, string>([
      [
        "src/application/garden-card.ts",
        "export function createExporter(r: unknown) { return r; }",
      ],
      [
        "src/infrastructure/http/garden-card.ts",
        "export function createHttpRenderer() { return {}; }",
      ],
      [
        "src/composition/garden-card.ts",
        [
          'import { createExporter } from "@/application/garden-card";',
          'import { createHttpRenderer } from "@/infrastructure/http/garden-card";',
          "export const defaultExporter = createExporter(createHttpRenderer());",
        ].join("\n"),
      ],
    ]);
    expect(checkFrontendArchitectureBoundaries(allowedFiles)).toEqual([]);

    const unauthorizedFiles = new Map<string, string>([
      ...allowedFiles,
      [
        "src/composition/unlisted-facade.ts",
        [
          'import { createExporter } from "@/application/garden-card";',
          'import { createHttpRenderer } from "@/infrastructure/http/garden-card";',
          "export const sneakyExporter = createExporter(createHttpRenderer());",
        ].join("\n"),
      ],
    ]);
    const violations = checkFrontendArchitectureBoundaries(unauthorizedFiles);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({
      file: "src/composition/unlisted-facade.ts",
      kind: "direct-adapter-import",
    });
  });

  it("allows UI to import a wired use case or port instance from a composition facade even though the facade transitively uses infrastructure", () => {
    const files = new Map<string, string>([
      [
        "src/application/ports/reminders.ts",
        "export interface ReminderStore { load(): string; }",
      ],
      [
        "src/application/garden-card.ts",
        "export interface Exporter { export(): void; } export function createExporter(r: unknown): Exporter { void r; return { export() {} }; }",
      ],
      [
        "src/infrastructure/http/garden-card.ts",
        "export function createHttpRenderer() { return {}; }",
      ],
      [
        "src/infrastructure/browser/reminders.ts",
        "export function createBrowserStore() { return { load: () => 'ok' }; }",
      ],
      [
        "src/composition/garden-card.ts",
        [
          'import { createExporter, type Exporter } from "@/application/garden-card";',
          'import { createHttpRenderer } from "@/infrastructure/http/garden-card";',
          'export type { Exporter } from "@/application/garden-card";',
          "export const defaultExporter: Exporter = createExporter(createHttpRenderer());",
        ].join("\n"),
      ],
      [
        "src/composition/reminders.ts",
        [
          'import type { ReminderStore } from "@/application/ports/reminders";',
          'import { createBrowserStore } from "@/infrastructure/browser/reminders";',
          "export const defaultStore: ReminderStore = createBrowserStore();",
        ].join("\n"),
      ],
      [
        "src/presentation/features/share/ShareSection.tsx",
        [
          'import { defaultExporter, type Exporter } from "@/composition/garden-card";',
          'import { defaultStore } from "@/composition/reminders";',
          "export const wired: [Exporter, unknown] = [defaultExporter, defaultStore];",
        ].join("\n"),
      ],
    ]);

    expect(checkFrontendArchitectureBoundaries(files)).toEqual([]);
  });

  it("terminates cleanly on re-export cycles without hanging and still detects adapter leaks in cyclic graphs", () => {
    const pureCycle = new Map<string, string>([
      [
        "src/presentation/features/cycle/a.ts",
        'export * from "./b"; export const fromA = 1;',
      ],
      [
        "src/presentation/features/cycle/b.ts",
        'export * from "./a"; export const fromB = 2;',
      ],
      [
        "src/presentation/features/cycle/Consumer.tsx",
        'import { fromA, fromB } from "./a"; export const sum = fromA + fromB;',
      ],
    ]);
    expect(checkFrontendArchitectureBoundaries(pureCycle)).toEqual([]);

    const cyclicLeak = new Map<string, string>([
      ["src/infrastructure/browser/reminders.ts", "export function rawAdapter() {}"],
      [
        "src/composition/reminders.ts",
        'export * from "../infrastructure/browser/reminders";',
      ],
      ["src/presentation/features/cycle/a.ts", 'export * from "./b";'],
      [
        "src/presentation/features/cycle/b.ts",
        'export * from "./a"; export * from "@/composition/reminders";',
      ],
      [
        "src/presentation/features/cycle/Consumer.tsx",
        'import { rawAdapter } from "./a"; export const leak = rawAdapter;',
      ],
    ]);

    const violations = checkFrontendArchitectureBoundaries(cyclicLeak);
    const consumerViolations = violations.filter(
      (v) => v.file === "src/presentation/features/cycle/Consumer.tsx",
    );
    expect(consumerViolations).toHaveLength(1);
    expect(consumerViolations[0]?.kind).toBe("reexported-adapter-import");
  });
});
