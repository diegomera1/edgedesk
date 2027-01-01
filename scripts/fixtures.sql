-- Reserved .invalid email addresses. Every identity and request is fictional.
INSERT OR IGNORE INTO organizations(id,name) VALUES ('kite','Kite Studio'),('tide','Tide Works');

INSERT OR IGNORE INTO members(id,org_id,subject,name,email,role) VALUES
('k-admin','kite','kite-admin','Morgan Ellis','morgan@kite.invalid','admin'),
('k-agent','kite','kite-agent','Alex Díaz','alex@kite.invalid','agent'),
('k-agent2','kite','kite-agent-2','Sana Park','sana@kite.invalid','agent'),
('k-guest','kite','kite-customer','Mila Brooks','mila@example.invalid','customer'),
('k-guest2','kite','kite-customer-2','Theo Chen','theo@example.invalid','customer'),
('k-guest3','kite','kite-customer-3','Emilia Stone','emilia@example.invalid','customer'),
('k-guest4','kite','kite-customer-4','David Patel','david@example.invalid','customer'),
('k-guest5','kite','kite-customer-5','Rosa Li','rosa@example.invalid','customer'),
('t-admin','tide','tide-admin','Casey Silva','casey@tide.invalid','admin'),
('t-agent','tide','tide-agent','Victor Cruz','victor@tide.invalid','agent'),
('t-guest','tide','tide-customer','Jules Ames','jules@example.invalid','customer');

INSERT OR IGNORE INTO tickets(id,org_id,ticket_no,title,description,status,priority,requester_id,assignee_id,created_by,created_at,updated_at,client_key) VALUES
('kite-1048','kite',1048,'Export is missing the final column','Hi team, the weekly report looks complete on screen, but when I download the CSV the last column is missing. We send this file every Friday. Could you take a look?','working','high','k-guest','k-agent','k-guest',unixepoch()-6800,unixepoch()-200,'demo-1048'),
('kite-1047','kite',1047,'Invite a teammate to my workspace','How can I invite our new editor without giving them billing access?','open','normal','k-guest2',NULL,'k-guest2',unixepoch()-800,unixepoch()-800,'demo-1047'),
('kite-1046','kite',1046,'Unable to finish checkout','The last step keeps spinning. I have tried two browsers and the button is still disabled.','open','urgent','k-guest3','k-admin','k-guest3',unixepoch()-1780,unixepoch()-1780,'demo-1046'),
('kite-1045','kite',1045,'Update the billing address','Please tell me how to change the address that appears on future invoices.','working','normal','k-guest4','k-agent','k-guest4',unixepoch()-12200,unixepoch()-3450,'demo-1045'),
('kite-1044','kite',1044,'Question about notifications','Can I receive just the weekly digest instead of a notification for every edit?','open','low','k-guest5',NULL,'k-guest5',unixepoch()-6450,unixepoch()-6450,'demo-1044'),
('kite-1043','kite',1043,'Reset a custom dashboard','I removed a card by mistake. Can I bring that layout back?','resolved','normal','k-guest','k-agent2','k-guest',unixepoch()-20200,unixepoch()-8810,'demo-1043'),
('kite-1042','kite',1042,'Mobile filter not saved','The mobile page opens with all filters cleared when I return.','working','high','k-guest2','k-admin','k-guest2',unixepoch()-28000,unixepoch()-14400,'demo-1042'),
('kite-1041','kite',1041,'Change the project logo','The replacement logo now appears on all pages. Thank you.','closed','low','k-guest4','k-agent2','k-guest4',unixepoch()-91800,unixepoch()-31100,'demo-1041'),
('tide-1048','tide',1048,'Sync the warehouse schedule','The dock schedule is only visible on the first tablet. Could a second device share that view?','open','high','t-guest','t-agent','t-guest',unixepoch()-5400,unixepoch()-690,'demo-2048'),
('tide-1047','tide',1047,'Set a delivery time window','We would like receiving hours to show up on the planning board.','working','normal','t-guest','t-admin','t-guest',unixepoch()-8400,unixepoch()-1200,'demo-2047');

INSERT OR IGNORE INTO messages(id,org_id,ticket_id,author_id,body,internal,created_at,client_key) VALUES
('sample-1','kite','kite-1048','k-agent','Thanks, Mila. Does this happen for every export, or just the weekly template?',0,unixepoch()-4110,'sample-message-a'),
('sample-2','kite','kite-1048','k-guest','Only the weekly template. The column is called “Hours logged”.',0,unixepoch()-780,'sample-message-b'),
('sample-3','kite','kite-1048','k-agent','Reproduced in the preview workspace. Check how the CSV serializer handles the final field.',1,unixepoch()-180,'sample-message-c');

INSERT OR IGNORE INTO audit_events(id,org_id,ticket_id,actor_id,action,target_id,created_at)
  SELECT 'seed-'||id,org_id,id,created_by,'ticket.imported',id,created_at FROM tickets WHERE client_key LIKE 'demo-%';

INSERT OR IGNORE INTO templates(id,org_id,label,body) VALUES
('k-received','kite','Acknowledge','Thank you for the details. We are checking this in our test workspace and will update you here.'),
('k-more','kite','Request details','Which browser and device are you using? Please remove any private details from example files.'),
('k-done','kite','Confirm resolution','The change is ready to review. Could you confirm whether the issue is resolved on your side?'),
('t-received','tide','Acknowledge dispatch','Our dispatch team is reviewing the schedule. We will confirm once the change is visible.');
