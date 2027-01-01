-- An audit row is inserted by the API inside the same D1 batch as the
-- mutation. This trigger makes a public event and its delivery intent atomic.
CREATE TRIGGER notify_public_event AFTER INSERT ON audit_events
WHEN NEW.action IN ('ticket.created','reply.added','ticket.updated','file.added')
BEGIN
  INSERT INTO outbox (event_id,org_id,recipient_id,updated_at)
  SELECT NEW.id,t.org_id,
    CASE WHEN t.requester_id = NEW.actor_id
      THEN COALESCE(t.assignee_id, (SELECT m.id FROM members m
        WHERE m.org_id=t.org_id AND m.role='admin' AND m.active=1 ORDER BY m.id LIMIT 1))
      ELSE t.requester_id END,
    NEW.created_at
  FROM tickets t WHERE t.org_id=NEW.org_id AND t.id=NEW.ticket_id;
END;

CREATE TRIGGER message_touch AFTER INSERT ON messages
BEGIN
  UPDATE tickets SET version=version+1,updated_at=NEW.created_at,
    status=CASE
      WHEN NEW.internal=0 AND NEW.author_id=requester_id AND status='resolved' THEN 'open'
      ELSE status END
    WHERE org_id=NEW.org_id AND id=NEW.ticket_id;
END;

CREATE TRIGGER attachment_touch AFTER INSERT ON attachments
BEGIN
  UPDATE tickets SET version=version+1,updated_at=NEW.created_at
    WHERE org_id=NEW.org_id AND id=NEW.ticket_id;
END;

CREATE TRIGGER valid_assignment_insert BEFORE INSERT ON tickets
WHEN NEW.assignee_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM members m WHERE m.org_id=NEW.org_id AND m.id=NEW.assignee_id
    AND m.role IN ('admin','agent') AND m.active=1)
BEGIN SELECT RAISE(ABORT,'assignee_not_active'); END;

CREATE TRIGGER valid_assignment_update BEFORE UPDATE OF assignee_id ON tickets
WHEN NEW.assignee_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM members m WHERE m.org_id=NEW.org_id AND m.id=NEW.assignee_id
    AND m.role IN ('admin','agent') AND m.active=1)
BEGIN SELECT RAISE(ABORT,'assignee_not_active'); END;

CREATE TRIGGER member_disable_guard BEFORE UPDATE OF active ON members
WHEN NEW.active=0 AND EXISTS (
  SELECT 1 FROM tickets t WHERE t.org_id=NEW.org_id AND t.assignee_id=NEW.id
    AND t.status IN ('open','working'))
BEGIN SELECT RAISE(ABORT,'reassign_first'); END;

CREATE TRIGGER drop_disabled_sessions AFTER UPDATE OF active ON members
WHEN NEW.active=0
BEGIN DELETE FROM sessions WHERE member_id=NEW.id; END;
