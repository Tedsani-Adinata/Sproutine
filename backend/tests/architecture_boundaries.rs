use std::fs;
use std::path::{Path, PathBuf};

fn collect_rs_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let entries = fs::read_dir(dir).expect("layer directory must be readable");
    for entry in entries {
        let path = entry.expect("directory entry must be readable").path();
        if path.is_dir() {
            collect_rs_files(&path, out);
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("rs") {
            out.push(path);
        }
    }
}

/// Removes line comments, block comments, and double-quoted string literals so boundary checks
/// inspect real Rust tokens (`use`, `pub use`, and fully-qualified paths).
fn strip_comments_and_strings(source: &str) -> String {
    let bytes = source.as_bytes();
    let mut out = String::with_capacity(source.len());
    let mut i = 0;

    while i < bytes.len() {
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'/' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            i += 2;
            let mut depth = 1usize;
            while i + 1 < bytes.len() && depth > 0 {
                if bytes[i] == b'/' && bytes[i + 1] == b'*' {
                    depth += 1;
                    i += 2;
                } else if bytes[i] == b'*' && bytes[i + 1] == b'/' {
                    depth -= 1;
                    i += 2;
                } else {
                    i += 1;
                }
            }
            out.push(' ');
            continue;
        }
        if bytes[i] == b'"' {
            i += 1;
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i += 2;
                    continue;
                }
                if bytes[i] == b'"' {
                    i += 1;
                    break;
                }
                i += 1;
            }
            out.push(' ');
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }

    out
}

fn contains_token_prefix(code: &str, forbidden: &str) -> bool {
    let bytes = code.as_bytes();
    let needle = forbidden.as_bytes();
    let mut start = 0;

    while let Some(offset) = code[start..].find(forbidden) {
        let idx = start + offset;
        let prev_ok = idx == 0 || !is_ident_char(bytes[idx - 1]);
        let next_idx = idx + needle.len();
        let next_ok = next_idx >= bytes.len() || !is_ident_char(bytes[next_idx]);
        if prev_ok && next_ok {
            return true;
        }
        start = idx + 1;
    }
    false
}

fn is_ident_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

#[test]
fn domain_and_application_layers_do_not_depend_on_frameworks_adapters_or_composition_root() {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let src_dir = manifest_dir.join("src");

    let forbidden_in_core = [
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

    let mut domain_files = Vec::new();
    collect_rs_files(&src_dir.join("domain"), &mut domain_files);
    assert!(!domain_files.is_empty(), "expected backend domain files");

    for file in &domain_files {
        let raw = fs::read_to_string(file).expect("read domain file");
        let code = strip_comments_and_strings(&raw);
        for forbidden in forbidden_in_core.iter().chain(["crate::application"].iter()) {
            assert!(
                !contains_token_prefix(&code, forbidden),
                "domain file {} must not reference `{forbidden}`",
                file.display()
            );
        }
    }

    let mut application_files = Vec::new();
    collect_rs_files(&src_dir.join("application"), &mut application_files);
    assert!(
        !application_files.is_empty(),
        "expected backend application files"
    );

    for file in &application_files {
        let raw = fs::read_to_string(file).expect("read application file");
        let code = strip_comments_and_strings(&raw);
        for forbidden in &forbidden_in_core {
            assert!(
                !contains_token_prefix(&code, forbidden),
                "application file {} must not reference `{forbidden}`",
                file.display()
            );
        }
    }
}

#[test]
fn account_repository_does_not_bypass_application_session_issuance() {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let account_repo = manifest_dir.join("src/infrastructure/account.rs");
    let raw = fs::read_to_string(&account_repo).expect("read infrastructure/account.rs");
    let code = strip_comments_and_strings(&raw);

    assert!(
        !contains_token_prefix(&code, "generate_session_token"),
        "infrastructure/account.rs must not generate session tokens directly"
    );
    assert!(
        !contains_token_prefix(&code, "hash_session_token"),
        "infrastructure/account.rs must not hash session tokens directly"
    );
}
