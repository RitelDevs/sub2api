# Completed mixed-owner WebSocket continuation

With `openai_409_omit_encrypted_history_enabled` enabled, an existing client
WebSocket can rebuild a current, provably unsent turn containing opaque history
from multiple completed producers. This closes the live-socket gap between the
send-boundary owner check and the existing readable continuation handler.

The gateway requires server-observed, successfully delivered provenance for every
function/custom tool call used by WS history recovery. A matching client pair
alone is insufficient. A separate bounded record binds the authenticated user/key,
group/session/model, exact call type/ID/name/arguments, producing delivery, and
original owner/epoch/shadow associations. Pending, failed, conflicting, missing,
reissued or unrelated-task calls are refused. The client result is its completion
report, not proof that an external side effect executed.

Proof scope is deliberately model-specific: a call delivered under M1 cannot
be replayed under M2 merely because the socket later selected M2. The inherited
model regression earns its real call on M2 before omitting the model; a separate
negative regression retains the M1-to-M2 case and requires zero B dispatches.
Calls delivered before this change, expired/evicted proofs, and calls without a
completed owner/shadow anchor cannot use this automatic WS recovery. Normal
forwarding and the existing Beta-off behavior do not acquire a replay permit.
No database migration is required. Rolling back ignores the separate proof
namespace; it does not restore proofs that have expired.

The gateway also requires a completed ownership observation for **every** supplied
opaque item, readable current intent, and complete, unique tool call/result
pairs. It discards provider pointers and historical ciphertext. In this mixed
WS case, it carries each complete original call and corresponding result as
inert JSON text in an assistant message. Call ID, call type, name, arguments
or custom input, result type and extensions stay associated even when same-name
parallel tools return in reverse order. No top-level callable history remains.
Current tool definitions and
schemas remain available for new tool work. The client keeps its existing
session identity and socket; no client confirmation or new conversation is
required for this supported branch.

Call proofs are reserved before exposing provider output and committed only after
the successful downstream terminal and original owner/epoch publication. Recovery
and physical send recheck the same proof and associations. Records contain only
internal fingerprints and route/delivery metadata (128 per principal, maximum
32 KiB each, 30-minute TTL); eviction loses recoverability. They are not logged.

The permit comes from a private before-write route check. The public
`encrypted_agent_recovery_owner_conflict` code alone never permits retry.
Unknown ownership, pending/failed/conflicted delivery, missing/duplicate or
incomplete tool pairs, unsupported result representations, and changed shadow
associations remain refusals. All original completed routes are checked again
at the physical send, including after history omission. Historical owner
records are retained. Identity, authorization, moderation and recovered-body
privacy, billing, model policy, admission, payload integrity and no-replay
checks remain in the normal handler/forwarder path.

The request log event `openai.agent_recovery_refused` adds allowlisted internal
subreasons and owner/tool structural counts, plus shadow lookup/epoch states.
It never adds bodies, ciphertext, item/call hashes or identifiers, credentials,
route addresses, or account labels. `unknown` and partial/unexamined states are
explicit; these diagnostics do not confer permission. The public error code,
message, logical HTTP status and WebSocket error/close contract remain intact.

Regression evidence uses authenticated ingress, production forwarding, isolated
Redis and loopback fake providers. It includes turn 53, fresh/live sockets,
account binding changes, exactly-once client tool effects, final wire schemas,
same-name parallel calls with swapped arguments and out-of-order results,
and terminal negative controls. The synthetic provider computes its answer
from the actual received call/result association. The CI restores exact production blobs in a
disposable checkout for behavioral RED, then runs the candidate with the race
detector. Compile errors, skips and panics are not accepted as RED.

This source branch is not an attribution of the historical incident: its exact
internal refusal subreason was not recorded. The deployed baseline already
contains #855 and #860. A before-dispatch refusal proves only that the current
generation was unsent; it says nothing about earlier turns' tools or charges.
Real-provider acceptance is **NOT EXECUTED**. A passing local fake-provider
oracle is not a production deployment or a guarantee that a provider will
accept every reconstructed conversation.

Shadow snapshots omit original typed agent envelopes with no readable content
or summary. Retained agent metadata and readable text become assistant history
when the original non-agent input/instructions independently supplies intent.
A readable agent summary that supplies the only available intent keeps its
portable user representation. Genuine user text is never reclassified based on
a gateway-like prefix or marker. Ownership and epoch fences retain the original
envelopes, and the latest-user intent rules are unchanged.

Tool provenance uses the current resolved forward model. An active WebSocket
may omit the optional model field after selecting it; that omission does not
create a new proof scope. A different resolved model still cannot borrow the
old proof. HTTP projection refusals retain their fixed stage in Ops metadata,
with input/controls change booleans confined to the diagnostic journal.

## First-frame client reports (opt-in)

The mixed-owner rules above still apply. A separate, deliberately lossy choice
is available for a **new** socket carrying full readable history, with no
provider pointer and no known encrypted producer. The deployment must enable
both `openai_409_omit_encrypted_history_enabled` and
`gateway.openai_ws.client_history_recovery_enabled` (default `false`). The
latter also controls the existing connection-local client-history feature.
Do not enable it globally to diagnose a missing proof.

Only an actual miss for an ordinary function/custom call may trigger this
projection. The gateway checks the original pair structure before normalization,
checks the remaining records in bounded batches, and rechecks missing records,
original owner observations, and any verified proofs at send time. A pending
record disappearing during verification is not an original miss. Failed,
conflicting, malformed, or changed proofs, incomplete or duplicate pairs,
unproven discovery catalogs, and unavailable stores are not missing records.
Unverified calls and their results become attributed, inert JSON text, never
native tool history, grants, or new shared readable shadows. Completed supported
hosted searches become reference text without provider ciphertext. Non-text
tool outputs and unsupported search shapes cannot use this fallback. Current
top-level tools remain available for new work. Historical `additional_tools`,
message extensions that could carry calls, incomplete items and account-bound
resources block this fallback. HTTP-only discovery proof is not a WS grant.
Only newly delivered outputs
can earn new proofs. This is not proof that the client's old effects succeeded.

An explicitly unsent later turn still needs the original completed response
and authenticated scope. An old client pair is eligible only if already present
in that socket's committed context and still missing from shared proofs at
handoff and at write time. New results need actual local delivery. A change
of user, API key, group, session, or forward model prevents handoff.

Input and projected message must each fit the smaller of the configured client
read limit and 32 MiB; at most 2,048 calls are considered for this path. The
shared request-processing budget also applies. A rejected first-frame memory
reservation closes with 1013, not a claim about missing proof. Retained per-socket plaintext
history remains limited to 8 MiB. Check `openai.ws_client_history_projected`
and `openai.ws_client_history_refused` for aggregate diagnostics, not delivery.

Only recovery 400/409/422 events and the corresponding missing-pointer 400 with a
confirmed unsent boundary include top-level `phase` (`before_dispatch` or
`before_upstream_write`) and boolean `request_written: false`. These refer to
the current generation only. Missing fields, a connection close, or a public
error code are **not** a retry permit. Never execute prior tools again to rebuild
history. Check the original terminal and billing receipt if delivery is uncertain.

The 422 contract includes `readable_history_unsupported` and
`readable_intent_missing`. In particular a non-text tool result rejected by
the projection, or a current encrypted Codex `NEW_TASK` / `MESSAGE` without a
readable payload, must not be treated as successfully reconstructed. A proof
failure or unsupported provider resource can still stop admission earlier.
Switching to HTTP cannot supply a missing agent payload. Preserve the original
route and envelope or provide the actual task or reply as readable content.

`gateway.openai_ws.client_first_message_timeout_seconds` remains an absolute
deadline (default 30 s). A positive `client_first_message_idle_timeout_seconds`
below that deadline limits inactivity during the first upload; `0` disables it.
Only nonempty reads of message data reset the idle timer. Keep the absolute
deadline even on slow links; neither setting extends the inter-turn deadline.
