use std::future::Future;

use crate::application::models::{CompletionDto, HabitDto};
use crate::domain::write_rules::validate_public_slug;

pub struct PublicGardenSnapshot {
    pub slug: String,
    pub timezone: String,
    pub habits: Vec<HabitDto>,
    pub completions: Vec<CompletionDto>,
}

pub trait PublicGardenReader: Sync {
    type Error;

    fn read_public_garden(
        &self,
        normalized_slug: &str,
    ) -> impl Future<Output = Result<Option<PublicGardenSnapshot>, Self::Error>> + Send;
}

pub enum PublicGardenLookupError<E> {
    NotFound,
    Repository(E),
}

pub async fn lookup_public_garden<R: PublicGardenReader>(
    reader: &R,
    raw_slug: &str,
) -> Result<PublicGardenSnapshot, PublicGardenLookupError<R::Error>> {
    let slug = validate_public_slug(raw_slug).map_err(|_| PublicGardenLookupError::NotFound)?;
    reader
        .read_public_garden(&slug)
        .await
        .map_err(PublicGardenLookupError::Repository)?
        .ok_or(PublicGardenLookupError::NotFound)
}

#[cfg(test)]
mod tests {
    use std::convert::Infallible;
    use std::sync::Mutex;

    use super::*;

    struct Reader {
        calls: Mutex<Vec<String>>,
        found: bool,
    }

    impl PublicGardenReader for Reader {
        type Error = Infallible;

        async fn read_public_garden(
            &self,
            normalized_slug: &str,
        ) -> Result<Option<PublicGardenSnapshot>, Self::Error> {
            self.calls.lock().unwrap().push(normalized_slug.to_string());
            Ok(self.found.then(|| PublicGardenSnapshot {
                slug: normalized_slug.to_string(),
                timezone: "UTC".to_string(),
                habits: vec![],
                completions: vec![],
            }))
        }
    }

    #[tokio::test]
    async fn validates_and_normalizes_before_reading() {
        let reader = Reader {
            calls: Mutex::new(vec![]),
            found: true,
        };

        let found = lookup_public_garden(&reader, "  My-Garden  ").await;
        assert!(matches!(found, Ok(PublicGardenSnapshot { .. })));
        assert_eq!(&*reader.calls.lock().unwrap(), &["my-garden"]);

        let invalid = lookup_public_garden(&reader, "admin").await;
        assert!(matches!(invalid, Err(PublicGardenLookupError::NotFound)));
        assert_eq!(reader.calls.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn missing_garden_is_not_found() {
        let reader = Reader {
            calls: Mutex::new(vec![]),
            found: false,
        };

        let result = lookup_public_garden(&reader, "available-slug").await;
        assert!(matches!(result, Err(PublicGardenLookupError::NotFound)));
        assert_eq!(&*reader.calls.lock().unwrap(), &["available-slug"]);
    }
}
