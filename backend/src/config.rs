use std::env;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub database_url: String,
    pub bind_addr: String,
    pub cookie_secure: bool,
    pub trust_proxy: bool,
    pub session_ttl_days: i64,
    pub auth_rate_limit_max: usize,
    pub auth_rate_limit_window_secs: u64,
}

fn parse_bool_env(name: &str, default: bool) -> Result<bool, String> {
    match env::var(name) {
        Err(_) => Ok(default),
        Ok(raw) => match raw.trim().to_ascii_lowercase().as_str() {
            "" => Ok(default),
            "true" | "1" => Ok(true),
            "false" | "0" => Ok(false),
            other => Err(format!(
                "Invalid boolean value '{other}' for {name} (expected true/false/1/0)"
            )),
        },
    }
}

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        let database_url = env::var("DATABASE_URL")
            .map_err(|_| "DATABASE_URL environment variable must be set".to_string())?;
        let bind_addr = env::var("BACKEND_BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into());
        let cookie_secure = parse_bool_env("COOKIE_SECURE", true)?;
        let trust_proxy = parse_bool_env("TRUST_PROXY", false)?;
        let session_ttl_days = env::var("SESSION_TTL_DAYS")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(30);
        let auth_rate_limit_max = env::var("AUTH_RATE_LIMIT_MAX")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(20);
        let auth_rate_limit_window_secs = env::var("AUTH_RATE_LIMIT_WINDOW_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(60);

        Ok(Self {
            database_url,
            bind_addr,
            cookie_secure,
            trust_proxy,
            session_ttl_days,
            auth_rate_limit_max,
            auth_rate_limit_window_secs,
        })
    }

    pub fn for_testing() -> Self {
        Self {
            database_url: String::new(),
            bind_addr: "127.0.0.1:0".into(),
            cookie_secure: false,
            trust_proxy: false,
            session_ttl_days: 30,
            auth_rate_limit_max: 20,
            auth_rate_limit_window_secs: 60,
        }
    }
}
