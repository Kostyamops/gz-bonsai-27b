#[path = "../src/mcp/confirmation.rs"]
mod confirmation;
use confirmation::*;
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};

fn request() -> WriteRequest {
    WriteRequest {
        profile_id: "calendar-test".into(),
        draft: WriteDraft::CreateEvent {
            title: "Test".into(),
            start: "2030-01-02T10:00:00Z".into(),
            end: "2030-01-02T11:00:00Z".into(),
            time_zone: "UTC".into(),
            calendar_id: "test".into(),
        },
    }
}
fn capability() -> WriteCapability {
    WriteCapability {
        profile_id: "calendar-test".into(),
        operation: "create_event".into(),
        tool_name: "create_event".into(),
        allowed: true,
    }
}

#[tokio::test]
async fn confirmation_is_bound_and_consumed_once() {
    let store = ConfirmationStore::default();
    let request = request();
    let cap = capability();
    let count = AtomicUsize::new(0);
    let token = store.prepare(request.clone(), &cap).unwrap();
    let invoke = |_: String, _: WriteRequest| async {
        count.fetch_add(1, Ordering::SeqCst);
        Ok(json!({"id":"test"}))
    };
    assert!(store.execute(&token, &request, &cap, invoke).await.is_ok());
    assert!(matches!(
        store.execute(&token, &request, &cap, invoke).await,
        Err(WriteFailure::Rejected(_))
    ));
    assert_eq!(count.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn changed_cancelled_and_revoked_confirmations_do_not_write() {
    let store = ConfirmationStore::default();
    let cap = capability();
    let original = request();
    let invoke = |_: String, _: WriteRequest| async { panic!("must not invoke") };
    let token = store.prepare(original.clone(), &cap).unwrap();
    let mut changed = original.clone();
    changed.profile_id = "other".into();
    assert!(matches!(
        store.execute(&token, &changed, &cap, invoke).await,
        Err(WriteFailure::Rejected(_))
    ));
    assert!(matches!(
        store.execute(&token, &original, &cap, invoke).await,
        Err(WriteFailure::Rejected(_))
    ));
    let token = store.prepare(original.clone(), &cap).unwrap();
    store.cancel(&token);
    assert!(matches!(
        store.execute(&token, &original, &cap, invoke).await,
        Err(WriteFailure::Rejected(_))
    ));
    let token = store.prepare(original.clone(), &cap).unwrap();
    let revoked = WriteCapability {
        allowed: false,
        ..cap.clone()
    };
    assert!(store.prepare(original.clone(), &revoked).is_err());
    assert!(matches!(
        store.execute(&token, &original, &revoked, invoke).await,
        Err(WriteFailure::Rejected(_))
    ));
}

#[tokio::test]
async fn tool_failure_is_not_retried() {
    let store = ConfirmationStore::default();
    let request = request();
    let cap = capability();
    let token = store.prepare(request.clone(), &cap).unwrap();
    assert_eq!(
        store
            .execute(&token, &request, &cap, |_, _| async {
                Err("denied".into())
            })
            .await,
        Err(WriteFailure::Failed("denied".into()))
    );
    assert!(matches!(
        store
            .execute(&token, &request, &cap, |_, _| async { Ok(json!({})) })
            .await,
        Err(WriteFailure::Rejected(_))
    ));
}
