#![forbid(unsafe_code)]
// Research-only library: no listener, no database, no deployment entrypoint.
#[cfg(test)]
mod tests {
    use laravel::config::Env;
    use laravel::crypt::{Cipher, Encrypter};
    use laravel::http::{Json, Request};
    use laravel::testing::MakesHttpRequests;
    use laravel::Application;
    use serde::Deserialize;
    use serde_json::{json, Value};

    // Laravel 0.3 validation projects vectors, not tuple fields. Preserve JSON arrays.
    type Span = Vec<u16>;

    #[derive(Deserialize, laravel::validation::Validate)]
    #[serde(deny_unknown_fields)]
    struct TimeCase {
        target: Span,
        confirmed: Vec<Span>,
        active: Vec<Span>,
    }

    fn valid(s: &Span) -> bool {
        s.len() == 2 && s[0] < s[1] && s[1] < 1440
    }

    fn evaluate(mut input: TimeCase) -> Option<Value> {
        if !valid(&input.target)
            || input.confirmed.len() > 64
            || input.active.len() > 64
            || !input.confirmed.iter().chain(&input.active).all(valid)
        {
            return None;
        }
        let target = input.target;
        input.confirmed.sort_unstable_by_key(|s| s[0]);
        let mut end = target[0];
        for span in input.confirmed {
            if span[0] > end {
                break;
            }
            end = end.max(span[1]);
        }
        Some(json!({
            "covered": end >= target[1],
            "overlap": input.active.iter().any(|s| target[0] < s[1] && s[0] < target[1])
        }))
    }

    async fn time_rules(request: Request) -> laravel::Result<Json<Value>> {
        let input: TimeCase = request.parse()?;
        let result = evaluate(input);
        laravel::abort_unless(result.is_some(), 422)?;
        Ok(Json(result.expect("validated result")))
    }

    fn application() -> Application {
        Application::configure()
            .replace_env(Env::from_iter([("APP_ENV", "testing")]))
            .with_config(|config, _| {
                config.app.url = "http://example.invalid".to_owned();
                config.app.key = Some(Encrypter::generate_key(Cipher::Aes256Cbc));
            })
            .with_routing(|routing, _| {
                routing.routes(|route| {
                    route.post("/research/v1/time-rules", time_rules);
                });
            })
            .create()
    }

    #[tokio::test]
    async fn oracle_cases_match_over_framework_http() {
        let corpus: Value = serde_json::from_str(include_str!("../time-cases.generated.json"))
            .expect("Generate synthetic corpus before compiling");
        let cases = corpus.as_array().expect("case array");
        assert_eq!(cases.len(), 518);
        let app = application();
        for case in cases {
            app.post("/research/v1/time-rules")
                .json(case["request"].clone())
                .await
                .assert_ok()
                .assert_json(case["expected"].clone());
        }
    }

    #[tokio::test]
    async fn invalid_input_fails_and_unregistered_route_is_denied() {
        let app = application();
        for input in [
            json!({"target":[480,480],"confirmed":[],"active":[]}),
            json!({"target":[480,630],"confirmed":[[480,1440]],"active":[]}),
            json!({"target":[480,630],"confirmed":vec![[480,630];65],"active":[]}),
            json!({"target":[480,630],"confirmed":[]}),
            json!({"target":[480],"confirmed":[],"active":[]}),
            json!({"target":[480,630,631],"confirmed":[],"active":[]}),
            json!({"target":[480,630],"confirmed":[[]],"active":[]}),
            json!({"target":[480,630],"confirmed":[],"active":[[630,480]]}),
        ] {
            app.post("/research/v1/time-rules").json(input).await.assert_status(422);
        }
        app.get("/research/v1/unknown").await.assert_not_found();
    }
}
