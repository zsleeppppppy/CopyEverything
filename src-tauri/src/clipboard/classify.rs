use regex::Regex;
use std::sync::LazyLock;

// Preclassification is used by SQLite filters, even while the webview is asleep.
// Detailed validation and rendering belong to the offline detector registry.
static SECRETS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
 r"(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?i:bearer)\s+[A-Za-z0-9_~+/=-]{20,})"
).unwrap()
});
static TOKEN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"eyJ[\w-]+\.[\w-]+\.[\w-]+").unwrap());
static RULES: LazyLock<Vec<(&str, Regex)>> = LazyLock::new(|| {
    [
 ("jwt",r"^[\w-]+\.[\w-]+\.[\w-]+$"),
 ("color",r"(?i)^(?:#(?:[a-f0-9]{3}|[a-f0-9]{6}|[a-f0-9]{8})|(?:rgba?|hsla?|oklch)\(.+\))$"),
 ("timestamp",r"^(?:[1-4]\d{9}(?:\d{3})?|\d{4}-\d\d-\d\d[T ]\d\d:\d\d.*)$"),
 ("cron",r"(?i)^(?:[\d*/,-]+\s+){3}[\dA-Z*/,-]+\s+[\dA-Z*/,-]+$"),
 ("math",r"(?i)^(?:(?:\d|[+*/%()^ .-]|pi|abs|sqrt|round|sin|cos)+|[-+\d.]+\s*(?:[kmgt]?i?b|px|rem|°?[cf]|kg|g|lb|mi|[kcm]?m|in|ft)(?:\s+(?:to|in|->|→)\s+.+)?)$"),
 ("base64",r"^[a-zA-Z0-9+/]+={0,2}$"),
 ("code",r"(?im)(?:^\s*(?:var |const |let |import |export |from .+ import |function |def |fn |pub |class |select |insert into |create table |delete from |update |interface |type |print\(|println!|console\.|use .+::|(?:sudo|curl|wget|chmod|mkdir|npm|pnpm|git|cargo|echo)\s+|#!/|<\w+[^>]*>)|=>|\{[^}]+:[^}]+\})")
].into_iter().map(|(k,p)|(k,Regex::new(p).unwrap())).collect()
});

pub fn sensitive(text: &str, protect_jwt: bool) -> bool {
    SECRETS.is_match(text) || (protect_jwt && TOKEN.is_match(text))
}

pub fn classify(text: &str) -> &'static str {
    use base64::{
        engine::general_purpose::{STANDARD, STANDARD_NO_PAD, URL_SAFE_NO_PAD},
        Engine,
    };
    let raw = text.trim();
    let t = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .unwrap_or(raw);
    if t.len() <= 524288
        && t.starts_with(['{', '['])
        && serde_json::from_str::<serde_json::Value>(t).is_ok()
    {
        return "json";
    }
    if (t.starts_with("https://") || t.starts_with("http://")) && url::Url::parse(t).is_ok() {
        return "url";
    }
    for (kind, rule) in RULES.iter() {
        if !rule.is_match(t) {
            continue;
        }
        match *kind {
            "jwt"
                if !t.split('.').take(2).all(|part| {
                    URL_SAFE_NO_PAD
                        .decode(part)
                        .ok()
                        .and_then(|v| serde_json::from_slice::<serde_json::Value>(&v).ok())
                        .is_some_and(|v| v.is_object())
                }) =>
            {
                continue
            }
            "math" if !t.chars().any(|c| c.is_ascii_digit()) || t.parse::<f64>().is_ok() => {
                continue
            }
            "base64" if !(16..=524288).contains(&t.len()) => continue,
            "base64"
                if !STANDARD
                    .decode(t)
                    .or_else(|_| STANDARD_NO_PAD.decode(t))
                    .ok()
                    .and_then(|v| String::from_utf8(v).ok())
                    .is_some_and(|s| {
                        s.chars()
                            .filter(|c| c.is_control() && !c.is_whitespace())
                            .count()
                            * 10
                            <= s.chars().count()
                    }) =>
            {
                continue
            }
            _ => return kind,
        }
    }
    "plain"
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn secrets() {
        for s in [
            "sk-1234567890abcdefghijkl",
            "ghp_123456789012345678901234567890",
            "AKIA1234567890123456",
            "-----BEGIN RSA PRIVATE KEY-----",
            "-----BEGIN PRIVATE KEY-----",
            "eyJ0eXAi.abc.def",
        ] {
            assert!(sensitive(s, true))
        }
        assert!(!sensitive("sk-short", true));
        assert!(!sensitive("eyJ0eXAi.abc.def", false));
    }
    #[test]
    fn kinds() {
        for (text, kind) in [
            ("[]", "json"),
            ("#aabbcc", "color"),
            ("0 9 * * *", "cron"),
            ("256MB to GB", "math"),
            ("https://example.org", "url"),
            ("fn main() {}", "code"),
            ("print(42)", "code"),
            ("git status", "code"),
            ("SGVsbG8sIHdvcmxkIQ==", "base64"),
            ("72°F to °C", "math"),
            ("12kg to lb", "math"),
            (
                "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.ZGVtbw",
                "jwt",
            ),
            ("1767160800", "timestamp"),
            ("hello", "plain"),
        ] {
            assert_eq!(classify(text), kind, "{text}");
        }
    }
}
