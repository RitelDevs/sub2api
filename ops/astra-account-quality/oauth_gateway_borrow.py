"""Astra account-quality evidence and conditional Astra/Sol borrowing policy.

No account/group PUT, cookie probe, quota refresh, or reset-credit use occurs.
"""
import concurrent.futures
from collections import Counter
import copy
from datetime import datetime, timedelta, timezone
import fcntl
import json
import math
import os
from pathlib import Path
import re
import shutil
import uuid
# The CLI can run under python -I; never depend on cwd/scriptdir in sys.path.
if 'candy' not in globals():
    import importlib.util
    import sys
    candy_spec = importlib.util.spec_from_file_location(
        'oauth_candy_cycle', Path(__file__).with_name('oauth_candy_cycle.py'))
    candy = sys.modules.get(candy_spec.name)
    if candy is None or Path(getattr(candy, '__file__', '')).resolve() != Path(candy_spec.origin).resolve():
        candy = importlib.util.module_from_spec(candy_spec)
        sys.modules[candy_spec.name] = candy
        candy_spec.loader.exec_module(candy)

SOURCE_POOL_LIMIT = 12
PENDING_RETRY_SECONDS = 300
PENDING_MAX_RETRY_SECONDS = 7 * 24 * 3600
LIMITED_FAST_SECONDS = 10 * 60
LIMITED_SLOW_SECONDS = 30 * 60
LIMITED_QUOTA_FRESHNESS = timedelta(hours=2)
QUALITY_TICK_SECONDS = 3 * 60

QUALITY_MODE = 'astra_controls_sol_v2'
DETECTION_MODELS = ('gpt-6-astra',)
ROUTE_MODELS = ('gpt-6-astra', 'gpt-6.1-sol')
BORROW_MODELS = tuple(sorted((*ROUTE_MODELS, 'gpt-6-sol')))
# Keep the old import surface for operators; it describes route models only.
MODELS = ROUTE_MODELS
POLICY_KEYS = ('openai_gateway_borrow_models', 'quality_candy_models', 'quality_candy',
               'openai_excel_bps', 'openai_excel_bps_required_group_ids',
               'openai_excel_bps_required_models', 'openai_gateway_borrow_quality_mode',
               'openai_gateway_borrow_quality_pending', 'openai_gateway_borrow_initial_ready',
               'openai_gateway_borrow_initial_ready_fingerprint')


def owned_policy(account):
    extra = account.get('extra') or {}
    return {key: copy.deepcopy(extra.get(key)) for key in POLICY_KEYS}


def identity(account):
    baseline = candy.recovery_snapshot(account)
    return {'credential_sha256': baseline['credential_sha256'], 'proxy_id': baseline['proxy_id']}


def model_supported(account, model):
    mapping = (account.get('credentials') or {}).get('model_mapping')
    return isinstance(mapping, dict) and model in mapping and mapping[model] == model


def previous_record(account, model, *, fresh=True):
    extra = account.get('extra') or {}
    if model not in DETECTION_MODELS:
        return None
    candidates = [extra.get('quality_candy')]
    if extra.get('openai_gateway_borrow_quality_mode') != QUALITY_MODE:
        candidates.append((extra.get('quality_candy_models') or {}).get(model))
    valid = [record for record in candidates if isinstance(record, dict)
             and matching_classification(account, record, model, 'medium', '21', fresh=fresh)]
    # Match the backend: latest confirmed classification wins; a later single
    # refresh breaks ties, and account record wins an exact tie.
    return max(valid, key=lambda record: (candy.timestamp(record['checked_at']),
               candy.timestamp(record['latest_probe_at'])), default=None)


def matching_classification(account, prior, model, reasoning, answer, *, fresh=False):
    if not classified(prior, model, reasoning, answer):
        return False
    if ('latest_probe_proxy_id' not in prior
            or prior.get('latest_probe_credential_sha256') != identity(account)['credential_sha256']
            or prior.get('latest_probe_proxy_id') != account.get('proxy_id')):
        return False
    observed = candy.timestamp(prior.get('latest_probe_at'))
    confirmed = candy.timestamp(prior.get('checked_at'))
    age = (datetime.now(timezone.utc) - observed).total_seconds() if observed else None
    if (observed is None or confirmed is None or observed < confirmed or age < -30
            or (fresh and age > 24 * 3600)):
        return False
    return True


def sampling_classification(account, model, reasoning, answer):
    """Historical confirmation selects 1+3 sampling; it never admits a source."""
    extra = account.get('extra') or {}
    account_mode = extra.get('openai_gateway_borrow_quality_mode') == QUALITY_MODE
    if model in (candy.SOL_LOW_MODEL, candy.ASTRA_CANDY_MODEL):
        if not account_mode:
            return None
        prior = extra.get('quality_candy')
    else:
        prior = previous_record(account, model, fresh=not account_mode)
    if not matching_classification(account, prior, model, reasoning, answer, fresh=not account_mode):
        return None
    if account_mode:
        if extra.get('openai_gateway_borrow_quality_pending') is True:
            return None
        owned = extra.get('openai_gateway_borrow_models')
        if owned is not None and not isinstance(owned, list):
            return None
        aliases = {'gpt-6-astra': 'gpt-6-astra', 'gpt-6.1-sol': 'gpt-6.1-sol',
                   'gpt-6-sol': 'gpt-6.1-sol'}
        if any(not isinstance(name, str) or name not in aliases for name in (owned or [])):
            return None
        scope = {aliases[name] for name in (owned or [])}
        expected = set(ROUTE_MODELS) if prior['state'] == 'degraded' else set()
        if scope != expected:
            return None
    return prior


def reusable_classification(account, reasoning, answer, run_id):
    """Migrate a stored real Astra classification without inventing a new sample."""
    extra = account.get('extra') or {}
    if extra.get('openai_gateway_borrow_quality_mode') == QUALITY_MODE:
        return None
    if extra.get('openai_gateway_borrow_quality_pending') is True:
        return None
    prior = previous_record(account, DETECTION_MODELS[0])
    if not matching_classification(account, prior, DETECTION_MODELS[0], reasoning, answer, fresh=True):
        return None
    return {'id': account['id'], 'previous_state': prior['state'], 'state': prior['state'],
        'baseline_policy': owned_policy(account), 'baseline_recovery': candy.recovery_snapshot(account),
        'checked_at': candy.utcnow(), 'classification_checked_at': prior['checked_at'],
        'samples': [], 'total': 0, 'correct': 0, 'run_id': run_id, 'model': DETECTION_MODELS[0],
        'reasoning_effort': reasoning, 'expected_answer': answer,
        'sampling_mode': 'migration', 'action': 'reuse_classification'}


def probe_metadata(model, expected_answer=None):
    if candy.uses_audio_probe(model, expected_answer):
        return candy.ASTRA_AUDIO_ALGORITHM, candy.ASTRA_AUDIO_PROMPT_SHA256
    if model == candy.ASTRA_CANDY_MODEL:
        return candy.ASTRA_DINGDONG_ALGORITHM, candy.SOL_LOW_PROMPT_SHA256
    if model == candy.SOL_LOW_MODEL:
        return candy.SOL_LOW_ALGORITHM, candy.SOL_LOW_PROMPT_SHA256
    return candy.ALGORITHM, candy.PROMPT_SHA256


def classified(prior, model, reasoning, answer):
    algorithm, prompt_sha = probe_metadata(model, answer)
    return bool(isinstance(prior, dict) and type(prior.get('version')) is int and prior['version'] == 1
        and re.fullmatch(r'[0-9]{8}T[0-9]{6}Z-[-_a-zA-Z0-9]{1,64}', str(prior.get('run_id') or ''))
        and prior.get('algorithm') == algorithm
        and prior.get('prompt_sha256') == prompt_sha and prior.get('model') == model
        and prior.get('reasoning_effort') == reasoning and prior.get('expected_answer') == answer
        and type(prior.get('total')) is int and prior['total'] == 4 and type(prior.get('correct')) is int
        and 0 <= prior['correct'] <= 4
        and prior.get('state') == ('healthy' if prior['correct'] >= 3 else 'degraded'))


def exhausted_quota(sample):
    if sample.get('curl_exit') != 0 or sample.get('http_status') != '429':
        return False
    if sample.get('failure_kind') == 'quota_exhausted':
        return True
    if sample.get('error_code') in ('usage_limit_reached', 'quota_exceeded', 'insufficient_quota', 'billing_hard_limit_reached'):
        return True
    headers = sample.get('quota_headers') or {}
    for window in ('primary', 'secondary'):
        try:
            if (float(headers.get('x-codex-' + window + '-used-percent', '-1')) >= 100
                    and float(headers.get('x-codex-' + window + '-reset-after-seconds', '0')) > 0):
                return True
        except (ValueError, TypeError):
            pass
    return False


def quota_identity_matches(account):
    credentials, extra = account['credentials'], account.get('extra') or {}
    for names in (('email', 'email_address'), ('chatgpt_account_id', 'account_id'),
                  ('workspace_id', 'chatgpt_workspace_id', 'organization_id', 'org_id')):
        values = {str(source[name]).strip().casefold() for source in (credentials, extra)
                  for name in names if source.get(name)}
        if len(values) > 1:
            return False
    return True


def limited_probe_interval(account, now, receipt=None):
    extra = account.get('extra') or {}
    limited = candy.timestamp(account.get('rate_limited_at'))
    reset = candy.timestamp(account.get('rate_limit_reset_at'))
    observed = candy.timestamp(extra.get('codex_usage_updated_at'))
    if (not limited or not reset or reset <= now or not observed
            or not limited <= observed <= now or now - observed >= LIMITED_QUOTA_FRESHNESS
            or not quota_identity_matches(account)):
        return LIMITED_FAST_SECONDS
    return quota_interval(extra, now, observed, receipt)


def quota_interval(extra, now, observed, receipt):
    invalid_key = 'codex_7d_permanent_disable_invalid_at'
    if invalid_key in extra:
        invalid = candy.timestamp(extra[invalid_key])
        if not invalid or invalid >= observed:
            return LIMITED_FAST_SECONDS
    if isinstance(receipt, dict) and receipt.get('codex_usage_updated_at') == extra['codex_usage_updated_at']:
        if any(extra.get(key) != value for key, value in receipt.items()):
            return LIMITED_FAST_SECONDS
        packet = receipt
    else:
        versions = extra.get('codex_usage_field_versions')
        stamp = str(extra.get('codex_usage_observed_at_ns', ''))
        if (not isinstance(versions, dict) or not re.fullmatch(r'[1-9][0-9]{0,18}', stamp)
                or int(stamp) // 1000 != int(observed.timestamp()) * 1000000 + observed.microsecond):
            return LIMITED_FAST_SECONDS
        packet = {key: value for key, value in extra.items() if str(versions.get(key)) == stamp}
    exhausted = False
    for window, minutes in (('5h', 300), ('7d', 10080)):
        prefix = f'codex_{window}_'
        if packet.get(prefix + 'used_percent') != 100:
            continue
        if packet.get(prefix + 'window_minutes') != minutes:
            return LIMITED_FAST_SECONDS
        relative_key, absolute_key = prefix + 'reset_after_seconds', prefix + 'reset_at'
        if any(key in extra and key not in packet for key in (relative_key, absolute_key)):
            return LIMITED_FAST_SECONDS
        deadline = candy.timestamp(packet.get(absolute_key))
        if absolute_key in packet and not deadline:
            return LIMITED_FAST_SECONDS
        if relative_key in packet:
            seconds = packet[relative_key]
            if type(seconds) is not int or not 0 < seconds <= minutes * 60:
                return LIMITED_FAST_SECONDS
            relative = observed + timedelta(seconds=seconds)
            if deadline and deadline != relative and deadline != relative.replace(microsecond=0):
                return LIMITED_FAST_SECONDS
            deadline = deadline or relative
        if not deadline or not now < deadline <= observed + timedelta(minutes=minutes):
            return LIMITED_FAST_SECONDS
        matching = [source for source in ('codex_primary_', 'codex_secondary_')
                    if packet.get(source + 'window_minutes') == minutes]
        if len(matching) > 1 or any(packet.get(source + 'used_percent') != 100 or
                packet.get(source + 'reset_after_seconds') != packet.get(relative_key) for source in matching):
            return LIMITED_FAST_SECONDS
        if window == '7d' and 'codex_7d_permanent_disable_evidence' in packet:
            proof = packet['codex_7d_permanent_disable_evidence']
            if (not isinstance(proof, dict) or candy.timestamp(proof.get('observed_at')) != observed
                    or proof.get('used_percent') != 100 or proof.get('window_minutes') != minutes
                    or proof.get('reset_after_seconds') != packet.get(relative_key)):
                return LIMITED_FAST_SECONDS
        exhausted = True
    return LIMITED_SLOW_SECONDS if exhausted else LIMITED_FAST_SECONDS


def same_exhausted_week(extra, packet, observed, now):
    """A newer usage poll may report the same weekly reset as an absolute time."""
    refreshed = candy.timestamp(extra.get('codex_usage_updated_at'))
    proof = extra.get('codex_7d_permanent_disable_evidence')
    versions = extra.get('codex_usage_field_versions')
    stamp = str(extra.get('codex_usage_observed_at_ns', ''))
    if (not refreshed or not observed < refreshed <= now
            or not isinstance(proof, dict) or not isinstance(versions, dict)
            or not re.fullmatch(r'[1-9][0-9]{0,18}', stamp)
            or int(stamp) // 1000 != int(refreshed.timestamp()) * 1000000 + refreshed.microsecond):
        return False
    keys = ('codex_7d_permanent_disable_evidence', 'codex_7d_reset_at',
            'codex_7d_used_percent', 'codex_7d_window_minutes')
    if any(str(versions.get(k)) != stamp for k in keys):
        return False
    reset = candy.timestamp(extra.get('codex_7d_reset_at'))
    original = candy.timestamp(packet.get('codex_7d_reset_at'))
    # Relative headers and absolute epoch seconds can round one second apart.
    return (packet.get('codex_7d_used_percent') == extra.get('codex_7d_used_percent') == proof.get('used_percent') == 100
            and extra.get('codex_7d_window_minutes') == proof.get('window_minutes') == 10080
            and candy.timestamp(proof.get('observed_at')) == refreshed
            and reset is not None and original is not None and reset > now
            and candy.timestamp(proof.get('reset_at')) == reset
            and abs((reset - original).total_seconds()) <= 1)


def scheduled_quota_holds(previous, accounts, now):
    """Carry a matched native 429 forward only while the same quota proof is current."""
    receipts = {item['id']: item for item in previous.get('quota_updates', []) if item.get('readback') == 'matched'}
    holds = {}
    for result in previous.get('results', []):
        account = accounts.get(result['id'])
        if (not account or result.get('model') != candy.ASTRA_CANDY_MODEL
                or not model_supported(account, candy.ASTRA_CANDY_MODEL)):
            continue
        if result.get('skipped') == 'confirmed_quota_backoff':
            packet = result.get('deferred_quota')
        elif result.get('stopped') == 'confirmed_shared_quota_exhausted':
            receipt = receipts.get(account['id'], {})
            samples = result.get('samples') or []
            if not samples or not exhausted_quota(samples[-1]) or not receipt.get('updated'):
                continue
            packet = receipt.get('quota')
            if not packet or candy.timestamp(samples[-1].get('quota_observed_at')) != candy.timestamp(
                    packet.get('codex_usage_updated_at')):
                continue
        else:
            continue
        baseline = result.get('baseline_recovery') or {}
        if (not isinstance(packet, dict) or not baseline.get('access_token_sha256')
                or baseline != candy.recovery_snapshot(account)):
            continue
        observed = candy.timestamp(packet.get('codex_usage_updated_at'))
        extra = account.get('extra') or {}
        if (not observed or not 0 <= (now - observed).total_seconds() < LIMITED_SLOW_SECONDS
                or not quota_identity_matches(account)
                or quota_interval(packet, now, observed, packet) != LIMITED_SLOW_SECONDS):
            continue
        if 'codex_7d_permanent_disable_invalid_at' in extra:
            invalid = candy.timestamp(extra['codex_7d_permanent_disable_invalid_at'])
            if not invalid or invalid >= observed:
                continue
        if (all(extra.get(k) == v for k, v in packet.items())
                or same_exhausted_week(extra, packet, observed, now)):
            holds[account['id']] = packet
    return holds


def limited_probe_plan(account, directory, now):
    path = directory / f"{account['id']}.json"
    previous = None
    if path.exists():
        previous = json.loads(path.read_text())
        if not isinstance(previous, dict) or previous.get('version') != 1:
            raise ValueError('invalid limited probe state')
    baseline = candy.recovery_snapshot(account)
    binding = {key: baseline[key] for key in ('credential_sha256', 'proxy_id', 'rate_limited_at', 'rate_limit_reset_at')}
    receipt = None
    target, missed = now, 0
    if previous is not None:
        target = candy.timestamp(previous.get('target_at'))
        attempted = candy.timestamp(previous.get('attempted_at'))
        if not target or not attempted or not target <= attempted <= now:
            raise ValueError('invalid limited probe clock')
        if previous.get('binding') == binding:
            receipt = previous.get('quota')
    interval = limited_probe_interval(account, now, receipt)
    if previous is None:
        limited = candy.timestamp(account.get('rate_limited_at'))
        if not limited or now - limited < timedelta(seconds=interval):
            return None
        target = now - (now - limited) % timedelta(seconds=interval)
    else:
        slots = (now - target) // timedelta(seconds=interval)
        if slots < 1 or (now - attempted).total_seconds() < interval - QUALITY_TICK_SECONDS:
            return None
        target += timedelta(seconds=slots * interval)
        missed = slots - 1
    return {'version': 1, 'target_at': target.isoformat(), 'interval_seconds': interval,
            'missed_slots': missed, 'binding': binding}


def reserve_limited_probe(account, directory, plan, now):
    lag = (now - candy.timestamp(plan['target_at'])).total_seconds()
    if lag < 0:
        raise ValueError('invalid limited probe clock')
    record = {**plan, 'attempted_at': now.isoformat(), 'lag_seconds': lag}
    directory.mkdir(mode=0o700, exist_ok=True)
    candy.legacy.save_private(directory / f"{account['id']}.json", record)
    return record


def limited_probe_blocker(account, now):
    extra = account.get('extra') or {}
    credentials = account.get('credentials') or {}
    if (type(account.get('id')) is not int or account['id'] <= 0
            or account.get('platform') != 'openai' or account.get('type') != 'oauth'
            or account.get('parent_account_id') is not None or account.get('status') != 'active'
            or str(credentials.get('auth_mode', '')).strip().lower() == 'agentidentity'
            or account.get('schedulable') is not True or extra.get('openai_excel_bps') is True
            or extra.get('openai_gateway_borrow_quality_pending') is True):
        return 'ineligible_limited_account'
    limited = candy.timestamp(account.get('rate_limited_at'))
    baseline = candy.recovery_snapshot(account)
    if (not limited or limited > now or not candy.timestamp(account.get('rate_limit_reset_at'))
            or not baseline['access_token_sha256'] or not baseline['chatgpt_account_id_sha256']
            or 'proxy_id' not in account or (account.get('proxy') or {}).get('id') != account['proxy_id']):
        return 'invalid_limited_identity_or_time'
    limits = extra.get('model_rate_limits') or {}
    if not isinstance(limits, dict):
        return 'invalid_model_limits'
    for model in (candy.ASTRA_AUDIO_MODEL, *DETECTION_MODELS):
        if model in limits:
            entry = limits[model]
            until = candy.timestamp(entry.get('rate_limit_reset_at')) if isinstance(entry, dict) else None
            if not until or until > now:
                return 'active_model_rate_limit'
    return None


def limited_gate_unchanged(account, current, baseline):
    return (isinstance(current, dict) and current.get('id') == account['id'] and current.get('platform') == 'openai'
            and current.get('type') == 'oauth' and current.get('parent_account_id') is None
            and candy.recovery_matches(current, baseline) and owned_policy(current) == owned_policy(account)
            and (current.get('extra') or {}).get('model_rate_limits') == (account.get('extra') or {}).get('model_rate_limits'))


def is_classified_degraded(account, model=None):
    extra = account.get('extra') or {}
    if extra.get('openai_gateway_borrow_quality_pending') is True:
        return False
    prior = extra.get('quality_candy')
    if isinstance(prior, dict) and prior.get('state') == 'degraded':
        return True
    if model:
        models = extra.get('quality_candy_models')
        if isinstance(models, dict):
            entry = models.get(model)
            if isinstance(entry, dict) and entry.get('state') == 'degraded':
                return True
    return False


def probe_skip_reason(account, *, limited_audio=False, skip_degraded=False, model=None):
    extra = account.get('extra') or {}
    if (extra.get('openai_gateway_borrow_quality_pending') is True
            and extra.get('openai_gateway_borrow_initial_ready') is not True):
        # A Free account without this native model cannot reach initial sampling.
        if (model and (account.get('credentials') or {}).get('plan_type') == 'free'
                and not model_supported(account, model)):
            return 'unsupported_model'
        return 'initial_defaults_pending'
    if account.get('status') not in (None, 'active') or account.get('schedulable') is False:
        return 'paused_or_inactive'
    if skip_degraded and is_classified_degraded(account, model):
        return 'already_degraded'
    now = datetime.now(timezone.utc)
    for field in ('rate_limit_reset_at', 'overload_until', 'temp_unschedulable_until'):
        if field == 'rate_limit_reset_at' and limited_audio:
            continue
        until = candy.timestamp(account.get(field))
        if limited_audio and account.get(field) is not None and not until:
            return 'active_' + field
        if until and until > now:
            # A bounded near-expiry sample can still establish the existing safe native recovery proof.
            if field == 'rate_limit_reset_at' and (until - now).total_seconds() <= 120:
                continue
            return 'active_' + field
    return None


def assess_model(account, model, *, initial, reasoning, expected_answer, run_id,
                 probe_fn=None, on_sample=None, skip_reason=None, limited_dir=None, limited_key=None,
                 skip_degraded=False):
    prior = sampling_classification(account, model, reasoning, expected_answer)
    valid_prior = prior is not None
    previous = prior['state'] if valid_prior else None
    bootstrap = not valid_prior
    result = {'id': account['id'], 'previous_state': previous,
        'baseline_policy': owned_policy(account), 'baseline_recovery': candy.recovery_snapshot(account),
        'probe_started_at': candy.utcnow(), 'samples': [], 'run_id': run_id, 'model': model,
        'reasoning_effort': reasoning, 'expected_answer': expected_answer,
        'sampling_mode': 'initial' if initial else 'bootstrap' if bootstrap else 'periodic'}
    now = datetime.now(timezone.utc)
    reset = candy.timestamp(account.get('rate_limit_reset_at'))
    limited_audio = (candy.uses_audio_probe(model, expected_answer) and account.get('rate_limit_reset_at') is not None
                     and (not reset or reset > now))
    skip_reason = skip_reason or probe_skip_reason(
        account, limited_audio=limited_audio, skip_degraded=skip_degraded and not initial, model=model)
    if limited_audio:
        result['limited_audio'] = True
        skip_reason = skip_reason or limited_probe_blocker(account, now)
        if initial or limited_dir is None or not limited_key:
            skip_reason = skip_reason or 'active_rate_limit_reset_at'
    if not skip_reason and (model not in (*DETECTION_MODELS, candy.SOL_LOW_MODEL, candy.ASTRA_CANDY_MODEL)
                            or not model_supported(account, model)):
        skip_reason = 'unsupported_model'
    if limited_audio and not skip_reason:
        try:
            plan = limited_probe_plan(account, limited_dir, now)
            if not plan:
                skip_reason = 'limited_probe_not_due'
            else:
                current = candy.legacy.admin('GET', f"/admin/accounts/{account['id']}", limited_key)
                started = datetime.now(timezone.utc)
                if not limited_gate_unchanged(account, current, result['baseline_recovery']) or reset <= started:
                    skip_reason = 'concurrent_gate_or_identity_change'
                else:
                    result['limited_probe'] = reserve_limited_probe(account, limited_dir, plan, started)
                    result['probe_started_at'] = started.isoformat()
        except (ValueError, OSError):
            skip_reason = 'invalid_limited_probe_state'
        except RuntimeError:
            skip_reason = 'limited_preflight_failed'
    if skip_reason:
        result.update(state='inconclusive', action='preserve', total=0, correct=0,
                      checked_at=candy.utcnow(), skipped=skip_reason)
        baseline = result['baseline_policy'].get('quality_candy')
        if skip_reason == 'already_degraded' and isinstance(baseline, dict) and baseline.get('state') == 'healthy':
            result['model_conflict'] = True
        return result
    target = 4 if initial or bootstrap else 1
    probe_fn = probe_fn or candy.probe
    while len(result['samples']) < target:
        options = {'timeout_seconds': 30} if limited_audio and not result['samples'] else {}
        sample = probe_fn(account, model, reasoning, expected_answer, **options)
        if limited_audio and (sample.get('protocol') != 'native_codex_responses'
                or sample.get('id') != account['id'] or sample.get('model') != model):
            sample = {'completed': False, 'error': 'invalid_native_probe_identity'}
        sample.update(number=len(result['samples']) + 1)
        sample['class'] = candy.sample_class(sample, model, expected_answer)
        result['samples'].append(sample)
        if on_sample:
            on_sample(result)
        if exhausted_quota(sample):
            result['stopped'] = ('confirmed_shared_quota_exhausted'
                if sample.get('failure_kind') == 'quota_exhausted' or sample.get('error_code') in (
                    'usage_limit_reached', 'quota_exceeded', 'insufficient_quota', 'billing_hard_limit_reached')
                else 'confirmed_model_quota_exhausted')
            break
        if sample.get('curl_exit') == 0 and sample.get('http_status') == '429':
            result['stopped'] = 'transient_model_rate_limit'
            break
        if sample.get('curl_exit') == 0 and sample.get('http_status') == '401':
            result['stopped'] = sample.get('failure_kind') or 'credential_rejected'
            break
        if sample['class'] == 'inconclusive':
            # Any incomplete attempt makes this confirmation round unusable.
            # Remaining attempts cannot establish a classification, so stop.
            result['stopped'] = 'incomplete_native_sample'
            break
        if target == 1 and sample['class'] != previous:
            target = 4
    complete = all(s['class'] != 'inconclusive' for s in result['samples'])
    result.update(total=len(result['samples']), correct=sum(s['class'] == 'healthy' for s in result['samples']),
                  checked_at=candy.utcnow(), state='inconclusive', action='preserve')
    if complete:
        result['state'] = ('healthy' if result['correct'] >= 3 else 'degraded') if target == 4 else result['samples'][0]['class']
        result['action'] = 'reconcile' if target == 4 else 'unchanged'
    if model == candy.ASTRA_CANDY_MODEL and expected_answer == candy.SOL_LOW_ANSWER:
        # Keep raw sample classes and the 3/4 contract. Never credit an outage as a correct answer.
        negative = [s for s in result['samples'] if s['class'] == 'degraded']
        overloads = sum(bool(s.get('overload_wrong_answer')) for s in negative)
        result.update(overloads=overloads, wrong_answers=len(negative) - overloads)
        if (complete and target == 4 and result['correct'] < 3 <= result['correct'] + overloads):
            result.update(state='inconclusive', action='preserve', stopped='overload_review')
    return result


def evidence(result):
    algorithm, prompt_sha = probe_metadata(result['model'], result.get('expected_answer'))
    return {key: result[key] for key in ('state', 'model', 'reasoning_effort', 'expected_answer',
                                       'correct', 'total', 'checked_at', 'run_id')} | {
        'algorithm': algorithm, 'prompt_sha256': prompt_sha}


def legacy_borrow_seed(account):
    """Carry the old fail-closed scope forward, without claiming per-model quality."""
    extra = account.get('extra') or {}
    prior = extra.get('quality_candy')
    if (extra.get('openai_gateway_borrow_models') is not None
            or extra.get('openai_excel_bps') is not True
            or not extra.get('openai_excel_bps_required_group_ids')
            or not isinstance(extra.get('openai_excel_bps_required_models'), list)
            or not isinstance(prior, dict)
            or not classified(prior, 'gpt-6-astra', prior.get('reasoning_effort'), prior.get('expected_answer'))):
        return []
    aliases = {'gpt-6-sol': 'gpt-6.1-sol', 'gpt-6.1-sol': 'gpt-6.1-sol', 'gpt-6-astra': 'gpt-6-astra'}
    return sorted({aliases[model] for model in extra['openai_excel_bps_required_models'] if model in aliases})


def desired_borrow(account, results):
    models = set((account.get('extra') or {}).get('openai_gateway_borrow_models') or legacy_borrow_seed(account))
    for result in results:
        if (result.get('model') not in (*DETECTION_MODELS, candy.SOL_LOW_MODEL, candy.ASTRA_CANDY_MODEL)
                or result['state'] not in ('healthy', 'degraded')
                or not (complete_native(result, allow_overload=True) or result.get('action') == 'reuse_classification')):
            continue
        # A completed probe controls all models covered by the account policy.
        return list(BORROW_MODELS) if result['state'] == 'degraded' else []
    return sorted(models)


def initial_configuration(account):
    # The existing initial-ready API compares these persisted fields atomically.
    return {field: account.get(field) for field in ('concurrency', 'load_factor', 'priority')} | {
        'group_ids': sorted(set(account.get('group_ids') or [])),
        'model_mapping': (account.get('credentials') or {}).get('model_mapping')}


def apply_account(account, results, key, backup_dir, *, restore_check=None):
    account_id = account['id']
    current = candy.legacy.admin('GET', f'/admin/accounts/{account_id}', key)
    if any(result.get('limited_audio') and not limited_gate_unchanged(account, current, result['baseline_recovery'])
           for result in results):
        return {'id': account_id, 'applied': False, 'skipped': 'concurrent_gate_or_identity_change'}
    if owned_policy(current) != owned_policy(account) or current.get('proxy_id') != account.get('proxy_id'):
        return {'id': account_id, 'applied': False, 'skipped': 'concurrent_policy_change'}
    if current.get('status') != 'active' or current.get('schedulable') is not True:
        return {'id': account_id, 'applied': False, 'skipped': 'paused_or_inactive'}
    completed = [r for r in results if r.get('model') in (*DETECTION_MODELS, candy.SOL_LOW_MODEL, candy.ASTRA_CANDY_MODEL)
                 and r['state'] in ('healthy', 'degraded') and complete_native(r, allow_overload=True)]
    reused = [r for r in results if r.get('model') in DETECTION_MODELS
              and r.get('action') == 'reuse_classification']
    if not completed and not reused:
        if results and all(r.get('skipped') == 'already_degraded' for r in results):
            return {'id': account_id, 'applied': False, 'skipped': 'already_degraded'}
        return {'id': account_id, 'applied': False, 'skipped': 'incomplete_probe_set'}
    extra = account.get('extra') or {}
    pending = (extra.get('openai_gateway_borrow_quality_mode') == QUALITY_MODE
               and extra.get('openai_gateway_borrow_quality_pending') is True)
    if pending and extra.get('openai_gateway_borrow_initial_ready') is not True:
        return {'id': account_id, 'applied': False, 'skipped': 'initial_defaults_pending'}
    if pending and initial_configuration(current) != initial_configuration(account):
        return {'id': account_id, 'applied': False, 'skipped': 'initial_configuration_changed_during_probe'}
    if restore_check:
        blocked = restore_check(current)
        if blocked:
            return {'id': account_id, 'applied': False, 'skipped': 'restore_preflight',
                    'error': blocked['skipped'], 'isolation': blocked}
    candy.legacy.save_private(backup_dir / f'account-{account_id}.borrow-before.json', current)
    if pending:
        # Ready is a completed defaults barrier, not a permanent freeze on user
        # edits. Re-observe the SAME configuration used for this fresh sample
        # round; the API retains its row-lock, identity and configuration CAS.
        ready_body = {'observed_at': candy.utcnow(), 'expected_proxy_id': account.get('proxy_id'),
            'credential_sha256': identity(account)['credential_sha256'],
            'expected_policy': owned_policy(account), 'expected_config': initial_configuration(account)}
        ready = candy.legacy.admin('POST', f'/admin/accounts/{account_id}/gateway-borrow-initial-ready', key, ready_body)
        if ready.get('id') != account_id:
            raise RuntimeError('initial readiness response identity mismatch')
        if not ready.get('applied') and ready.get('reason') != 'unchanged':
            return {'id': account_id, 'applied': False, 'skipped': ready.get('reason', 'initial_readiness_not_confirmed')}
        after = candy.legacy.admin('GET', f'/admin/accounts/{account_id}', key)
        expected_policy = owned_policy(account)
        expected_policy['openai_gateway_borrow_initial_ready_fingerprint'] = (after.get('extra') or {}).get('openai_gateway_borrow_initial_ready_fingerprint')
        if (not expected_policy['openai_gateway_borrow_initial_ready_fingerprint']
                or owned_policy(after) != expected_policy or after.get('proxy_id') != account.get('proxy_id')
                or initial_configuration(after) != initial_configuration(account)
                or after.get('status') != 'active' or after.get('schedulable') is not True):
            raise RuntimeError('initial readiness readback changed')
        # Admin GET intentionally redacts tokens. Keep the sampled credential
        # identity for both server-side CAS operations; refresh only the policy.
        account = dict(account, extra=after.get('extra'))
        current = after
    payload = {'policy_mode': QUALITY_MODE,
        'observed_at': min(r['checked_at'] for r in completed) if completed else candy.utcnow(),
        'expected_proxy_id': account.get('proxy_id'),
        'credential_sha256': identity(account)['credential_sha256'],
        'expected_policy': owned_policy(account),
        'model_results': {r['model']: evidence(r) for r in completed},
        'borrow_models': desired_borrow(account, completed or reused), 'retire_bps': bool(legacy_borrow_seed(account))}
    outcome = candy.legacy.admin('POST', f'/admin/accounts/{account_id}/gateway-borrow-policy', key, payload)
    if outcome.get('id') != account_id:
        raise RuntimeError(f'account {account_id} unexpected borrow response identity')
    if not outcome.get('applied'):
        return {'id': account_id, 'applied': False, 'skipped': outcome.get('reason', 'conditional_policy_not_applied')}
    after = candy.legacy.admin('GET', f'/admin/accounts/{account_id}', key)
    if sorted((after.get('extra') or {}).get('openai_gateway_borrow_models') or []) != payload['borrow_models']:
        raise RuntimeError(f'account {account_id} borrow policy readback mismatch')
    if ((after.get('extra') or {}).get('openai_gateway_borrow_quality_mode') != QUALITY_MODE
            or (after.get('extra') or {}).get('openai_gateway_borrow_quality_pending') is True):
        raise RuntimeError(f'account {account_id} quality mode readback mismatch')
    for field in ('group_ids', 'status', 'schedulable', 'proxy_id', 'concurrency', 'load_factor', 'priority'):
        if after.get(field) != current.get(field):
            raise RuntimeError(f'account {account_id} unexpected borrow {field} change')
    if candy.group_allowed_models(after) != candy.group_allowed_models(current):
        raise RuntimeError(f'account {account_id} unexpected group ACL change')
    return {'id': account_id, 'applied': True, 'change': ['gateway_borrow_policy'], 'reason': outcome.get('reason')}


def complete_native(result, *, allow_overload=False):
    samples = result.get('samples') or []
    return len(samples) in (1, 4) and result['total'] == len(samples) and all(
        (allow_overload or (not sample.get('overload_wrong_answer') and not sample.get('audio_unsupported')))
        and candy.sample_class(sample, result['model'], result['expected_answer']) in ('healthy', 'degraded')
        for sample in samples)


def pending_retry_record(account, results, *, now=None):
    """Bound minute retries without changing account quality or cooldowns."""
    now = now or datetime.now(timezone.utc)
    retry_at = now + timedelta(seconds=PENDING_RETRY_SECONDS)
    reason = 'initial_classification_not_verified'
    reset_times = []
    for result in results:
        for sample in result.get('samples') or []:
            if sample.get('curl_exit') != 0 or sample.get('http_status') != '429':
                continue
            headers = sample.get('quota_headers') or {}
            observed = candy.timestamp(sample.get('quota_observed_at'))
            if observed is None or not -30 <= (now - observed).total_seconds() <= 600:
                continue
            for window in ('primary', 'secondary'):
                try:
                    used = float(headers.get('x-codex-' + window + '-used-percent', '-1'))
                    seconds = float(headers.get('x-codex-' + window + '-reset-after-seconds', '0'))
                    if not (math.isfinite(used) and used == 100 and math.isfinite(seconds) and seconds > 0):
                        continue
                    reset = observed + timedelta(seconds=min(seconds, PENDING_MAX_RETRY_SECONDS))
                    if reset > now:
                        reset_times.append(reset)
                except (ValueError, TypeError, OverflowError):
                    continue
    if reset_times:
        retry_at = min(max(reset_times), now + timedelta(seconds=PENDING_MAX_RETRY_SECONDS))
        reason = 'observed_quota_exhausted'
    return {**identity(account), 'retry_after': retry_at.isoformat(), 'reason': reason}


def pending_retry_active(account, record, *, now=None):
    if not isinstance(record, dict) or any(record.get(key) != value for key, value in identity(account).items()):
        return False
    until = candy.timestamp(record.get('retry_after'))
    now = now or datetime.now(timezone.utc)
    return until is not None and 0 < (until - now).total_seconds() <= PENDING_MAX_RETRY_SECONDS


def source_history_scores(items):
    """Rank actual target success and attributable failures; never infer model readiness."""
    by_source = {}
    now = datetime.now(timezone.utc)
    attributed_failures = {'target_probe_degraded', 'target_quality_failed',
                          'target_ticket_failed', 'ticket_not_qualified',
                          'target_ticket_validation_failed'}
    for item in items:
        source = item.get('source_account_id')
        if type(source) is not int or source <= 0:
            continue
        passed = candy.timestamp(item.get('last_pass'))
        failed = candy.timestamp(item.get('last_failure'))
        reason = item.get('last_reason')
        events = by_source.setdefault(source, {'pass': None, 'failure': None})
        if (item.get('target_account_id', 1) > 0 and passed
                and 0 <= (now - passed).total_seconds() <= 24 * 3600):
            events['pass'] = max(events['pass'] or passed, passed)
        if (reason in attributed_failures and failed
                and 0 <= (now - failed).total_seconds() <= 15 * 60):
            events['failure'] = max(events['failure'] or failed, failed)
    scores = {}
    for source, events in by_source.items():
        passed, failed = events['pass'], events['failure']
        if failed and (not passed or failed >= passed):
            scores[source] = (-1, failed.timestamp())
        elif passed:
            scores[source] = (1, passed.timestamp())
    return scores


def routing_payload(current, accounts, results, history_items=(), *, pending_only=False, partial=False,
                    observed_account_ids=None):
    by_id = {a['id']: a for a in accounts}
    by_model = {(r['id'], r['model']): r for r in results}
    observed_ids = set(observed_account_ids if observed_account_ids is not None else
                       (r['id'] for r in results if r.get('samples')))
    targets = {}
    for account in accounts:
        owned = (account.get('extra') or {}).get('openai_gateway_borrow_models') or []
        models = list(ROUTE_MODELS) if any(model in owned for model in BORROW_MODELS) else []
        if models:
            targets[str(account['id'])] = models
    # Quality is account-wide; normal cycles require a real Astra probe in this run.
    sources = []
    preserve_registered = pending_only or any(r.get('action') == 'reuse_classification' for r in results)
    for account_id, account in by_id.items():
        if (str(account_id) in targets or account.get('status') != 'active' or account.get('schedulable') is not True
                or not model_supported(account, DETECTION_MODELS[0])):
            continue
        if any(candy.timestamp(account.get(field)) and candy.timestamp(account[field]) > datetime.now(timezone.utc)
               for field in ('rate_limit_reset_at', 'overload_until', 'temp_unschedulable_until')):
            continue
        r = by_model.get((account_id, DETECTION_MODELS[0]))
        if (r and r['state'] == 'healthy' and complete_native(r)
                and r['baseline_recovery']['credential_sha256'] == identity(account)['credential_sha256']
                and r['baseline_recovery']['proxy_id'] == account.get('proxy_id')
                and candy.timestamp(r['checked_at']) is not None
                and 0 <= (datetime.now(timezone.utc) - candy.timestamp(r['checked_at'])).total_seconds() <= 600):
            sources.append((r['checked_at'], account_id))
        elif account_id not in observed_ids and (preserve_registered or (partial and r is None)) and account_id in (
                (current.get('cookie_pool') or {}).get('source_account_ids') or []):
            # The minute pending run must not empty a live source pool just because
            # it deliberately does not re-probe established accounts.
            prior = previous_record(account, DETECTION_MODELS[0])
            if matching_classification(account, prior, DETECTION_MODELS[0], 'medium', '21', fresh=True) and prior['state'] == 'healthy':
                sources.append((prior.get('latest_probe_at') or prior['checked_at'], account_id))
    history_scores = source_history_scores(history_items)
    old_sources = set((current.get('cookie_pool') or {}).get('source_account_ids') or [])
    # Keep demonstrated good candidates; rotate only the neutral exploration slots.
    sources.sort(key=lambda entry: (history_scores.get(entry[1], (0, 0)),
        entry[1] not in old_sources if history_scores.get(entry[1], (0, 0))[0] == 0 else False,
        entry[0], entry[1]), reverse=True)
    # Membership carries selection; stable ordering avoids needless pool revisions.
    source_ids = sorted(account_id for _, account_id in sources[:SOURCE_POOL_LIMIT])
    target_ids = sorted(int(account_id) for account_id in targets)
    if len(target_ids) > 64:
        raise RuntimeError('borrow target pool exceeds configured capacity; required account policy retained')
    desired = copy.deepcopy(current)
    desired['auto_quality'] = True
    desired['quality_mode'] = QUALITY_MODE
    desired['account_scheduling'] = False
    pool = desired.setdefault('cookie_pool', {})
    pool.update(enabled=True, quality_mode=QUALITY_MODE, models=list(ROUTE_MODELS), target_models=targets,
                source_account_ids=source_ids, target_account_ids=target_ids,
                ip_affinity=False, rotate_nodes=False)
    desired.setdefault('ws_session', {})['enabled'] = False
    return desired


def update_routing(accounts, results, key, backup_dir, *, pending_only=False, partial=False,
                   observed_account_ids=None):
    current = candy.legacy.admin('GET', '/admin/settings/astra-routing', key)
    # The bounded read contains no credentials and is advisory only; failure keeps fresh-native ordering.
    try:
        history = candy.legacy.admin('GET', '/admin/accounts/astra-gateway/history?passed=false&page=1', key)
        history_items = (history.get('items') or [])[:20]
        for page in (2, 3):
            if len(history_items) < (page - 1) * 20 or history.get('total', len(history_items)) <= len(history_items):
                break
            history = candy.legacy.admin('GET', f'/admin/accounts/astra-gateway/history?passed=false&page={page}', key)
            history_items.extend((history.get('items') or [])[:20])
    except Exception:
        history_items = []
    desired = routing_payload(current, accounts, results, history_items, pending_only=pending_only, partial=partial,
                              observed_account_ids=observed_account_ids)
    candy.legacy.save_private(backup_dir / 'astra-routing-before.json', current)
    fresh = candy.legacy.admin('GET', '/admin/settings/astra-routing', key)
    if fresh != current:
        return {'updated': False, 'skipped': 'concurrent_routing_change'}
    if desired == current:
        pool = current.get('cookie_pool') or {}
        return {'updated': False, 'skipped': 'unchanged', 'sources': pool.get('source_account_ids', []),
                'targets': pool.get('target_account_ids', [])}
    response = candy.legacy.admin('PUT', '/admin/settings/astra-routing', key, desired)
    after = candy.legacy.admin('GET', '/admin/settings/astra-routing', key)
    for field in ('auto_quality', 'quality_mode', 'account_scheduling', 'cookie_pool', 'ws_session'):
        if after.get(field) != response.get(field):
            raise RuntimeError('borrow routing readback mismatch')
    if after.get('quality_mode') != QUALITY_MODE:
        raise RuntimeError('borrow routing quality mode mismatch')
    pool = after.get('cookie_pool') or {}
    for field in ('enabled', 'quality_mode', 'models', 'target_models', 'source_account_ids', 'target_account_ids', 'ip_affinity', 'rotate_nodes'):
        if pool.get(field) != desired['cookie_pool'].get(field):
            raise RuntimeError('borrow routing desired policy mismatch')
    return {'updated': True, 'sources': pool['source_account_ids'], 'targets': pool['target_account_ids']}


def compact(summary):
    results = summary['results']
    models = sorted({r['model'] for r in results})
    output = {'run_id': summary['run_id'], 'route_mode': 'borrow',
        'accounts': len({r['id'] for r in results}), 'probes': sum(r['total'] for r in results),
        'quality_mode': QUALITY_MODE,
        'probe_skipped': dict(Counter(r['skipped'] for r in results if r.get('skipped'))),
        'overloads': sum(r.get('overloads', 0) for r in results),
        'wrong_answers': sum(r.get('wrong_answers', 0) for r in results),
        'model_conflict': [r['id'] for r in results if r.get('model_conflict')],
        'overload_review': [r['id'] for r in results if r.get('stopped') == 'overload_review'],
        'sampled_inconclusive': sum(r['state'] == 'inconclusive' and r['total'] > 0 for r in results),
        'isolation_changed': sum(bool(c.get('isolation', {}).get('applied')) for c in summary.get('changes', [])),
        'models': {model: {state: sum(r['model'] == model and r['state'] == state for r in results)
            for state in ('healthy', 'degraded', 'inconclusive')} for model in models},
        'changed': sum(bool(c.get('applied')) for c in summary.get('changes', [])),
        'limited_attempts': sum(bool(result.get('limited_probe')) for result in results),
        'limited_missed_slots': sum(result.get('limited_probe', {}).get('missed_slots', 0) for result in results),
        'limited_schedule_errors': [result['id'] for result in results if result.get('skipped') in (
            'invalid_limited_probe_state', 'limited_preflight_failed')],
        'apply_errors': [c['id'] for c in summary.get('changes', []) if c.get('error')],
        'isolation_errors': [c['isolation'] for c in summary.get('changes', [])
                             if c.get('error') and 'isolation' in c],
        'skipped_concurrent': [c['id'] for c in summary.get('changes', []) if c.get('skipped') in (
            'concurrent_policy_change', 'policy_or_identity_changed', 'stale_observation', 'stale_model_result')],
        'apply_skipped': {reason: sum(c.get('skipped') == reason for c in summary.get('changes', []))
                          for reason in sorted({c['skipped'] for c in summary.get('changes', []) if c.get('skipped')})},
        'recovered': sum(bool(r.get('recovered')) for r in summary.get('recoveries', [])),
        'recovery_errors': [r['id'] for r in summary.get('recoveries', []) if r.get('error')],
        'quota_updated': sum(bool(q.get('updated')) for q in summary.get('quota_updates', [])),
        'quota_errors': [q['id'] for q in summary.get('quota_updates', []) if q.get('error')],
        'routing': summary.get('routing')}
    # Existing health collector consumes these aggregate keys.
    output.update({state: sum(r['state'] == state for r in results) for state in ('healthy', 'degraded', 'inconclusive')})
    return output


CANDY_RUNS_KEEP = 300
_RUN_DIR_PATTERN = re.compile(r'^[0-9]{8}T[0-9]{6}Z-[-_a-zA-Z0-9]{1,64}$')


def prune_old_run_dirs(runs_root, keep=CANDY_RUNS_KEEP):
    if keep <= 0 or not runs_root.is_dir():
        return 0
    entries = sorted(
        (entry for entry in runs_root.iterdir()
         if entry.is_dir() and not entry.is_symlink() and _RUN_DIR_PATTERN.fullmatch(entry.name)),
        key=lambda entry: entry.name,
        reverse=True,
    )
    removed = 0
    for stale in entries[keep:]:
        try:
            shutil.rmtree(stale)
            removed += 1
        except OSError:
            pass
    return removed


def run_borrow(*, state_dir, initial=False, apply=False, account_ids=(), reasoning='medium',
               expected_answer='21', apply_record=None, max_age_minutes=180, workers=4,
               pending_only=False, isolation=False, sol_low=False, astra_candy=False, astra_audio=False,
               skip_degraded=False, manual=False):
    if workers not in range(1, 5) or not re.fullmatch(r'\d+', expected_answer):
        raise ValueError('invalid candy run arguments')
    if reasoning != 'medium' or expected_answer != '21':
        raise ValueError('account-quality mode requires Astra medium and answer 21')
    detection_models = DETECTION_MODELS
    if sum(bool(x) for x in (sol_low, astra_candy, astra_audio)) > 1 or (
            (sol_low or astra_candy or astra_audio) and not isolation):
        raise ValueError('Select one low quality probe in isolation mode')
    if astra_audio:
        detection_models = (candy.ASTRA_AUDIO_MODEL,)
        reasoning, expected_answer = candy.ASTRA_AUDIO_EFFORT, candy.ASTRA_AUDIO_ANSWER
    elif astra_candy:
        detection_models = (candy.ASTRA_CANDY_MODEL,)
        reasoning, expected_answer = candy.ASTRA_CANDY_EFFORT, candy.SOL_LOW_ANSWER
    elif sol_low:
        detection_models = (candy.SOL_LOW_MODEL,)
        reasoning, expected_answer = candy.SOL_LOW_EFFORT, candy.SOL_LOW_ANSWER
    algorithm, prompt_sha256 = probe_metadata(detection_models[0], expected_answer)
    if apply_record:
        raise ValueError('borrow mode requires fresh native probes; replay is disabled')
    os.umask(0o077)
    state_dir = Path(state_dir)
    with candy.legacy.open_cycle_lock(state_dir) as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            output = {'route_mode': 'isolate' if isolation else 'borrow', 'pending_only': pending_only, 'skipped': 'cycle_busy'}
            print(json.dumps(output, sort_keys=True), flush=True)
            return output
        prefix = 'manual-' if manual else ''
        last_path = state_dir / ('pending-last-run.json' if pending_only else prefix + 'last-run.json')
        history_path = None if pending_only else state_dir / (prefix + 'candy-history.json')
        history = candy.legacy.prepare_records(state_dir, last_path, history_path)
        isolator = None
        if isolation:
            import importlib.util
            spec = importlib.util.spec_from_file_location(
                'oauth_quality_isolation', Path(__file__).with_name('oauth_quality_isolation.py'))
            isolator = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(isolator)
        accounts = candy.inventory()
        selected = [a for a in accounts if not account_ids or a['id'] in account_ids]
        if manual and account_ids and set(account_ids) != {a['id'] for a in selected}:
            raise ValueError('manual quality selection contains unknown OAuth accounts')
        if len({account['id'] for account in selected}) != len(selected):
            raise ValueError('duplicate account in quality inventory')
        retry_path = state_dir / 'pending-retry.json'
        pending_retries = json.loads(retry_path.read_text()) if retry_path.exists() else {}
        if not isinstance(pending_retries, dict):
            raise ValueError('invalid initial-classification retry state')
        if pending_only:
            selected = [a for a in selected
                if (a.get('extra') or {}).get('openai_gateway_borrow_quality_pending') is True
                and (a.get('extra') or {}).get('openai_gateway_borrow_initial_ready') is True
                and a.get('status') == 'active' and a.get('schedulable') is True
                and model_supported(a, detection_models[0])]
            ready_count = len(selected)
            selected = [a for a in selected if not pending_retry_active(a, pending_retries.get(str(a['id'])))]
        if not selected:
            if pending_only:
                output = {'route_mode': 'isolate' if isolation else 'borrow', 'pending_only': True,
                          'skipped': 'pending_retry_deferred' if ready_count else 'no_ready_pending_accounts'}
                print(json.dumps(output, sort_keys=True), flush=True)
                return output
            raise ValueError('empty OAuth inventory')
        key = (state_dir / 'admin-key').read_text().strip()
        if apply and not key:
            raise ValueError('missing quality writer authorization')
        limited_dir = None
        if apply and isolation and astra_audio and not (pending_only or initial or account_ids):
            limited_dir = state_dir / 'native-limit-probes'
        holds = {}
        if (apply and isolation and astra_candy and last_path.exists()
                and not (manual or pending_only or initial or account_ids)):
            previous = json.loads(last_path.read_text())
            holds = scheduled_quota_holds(previous, {a['id']: a for a in selected}, datetime.now(timezone.utc))
        run_id = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
        run_dir = state_dir / 'candy-runs' / run_id
        run_dir.mkdir(mode=0o700, parents=True)
        summary = {'at': candy.utcnow(), 'run_id': run_id, 'algorithm': algorithm,
                   'prompt_sha256': prompt_sha256, 'route_mode': 'isolate' if isolation else 'borrow', 'results': [],
                   'quality_mode': QUALITY_MODE, 'pending_only': pending_only,
                   'isolation': isolation,
                   'changes': [], 'recoveries': [], 'quota_updates': [], 'applied': apply}
        def task(account):
            out = []
            deferred = holds.get(account['id'])
            stop_reason = 'confirmed_quota_backoff' if deferred else None
            for model in detection_models:
                path = run_dir / f"account-{account['id']}-{model}.json"
                result = None if initial or sol_low or astra_candy or astra_audio else reusable_classification(account, reasoning, expected_answer, run_id)
                if result is None:
                    result = assess_model(account, model, initial=initial or pending_only, reasoning=reasoning,
                        expected_answer=expected_answer, run_id=run_id, skip_reason=stop_reason,
                        limited_dir=limited_dir, limited_key=key if limited_dir else None,
                        skip_degraded=skip_degraded and not initial and not account_ids and not pending_only,
                        on_sample=lambda partial: candy.legacy.save_private(path, partial))
                if deferred:
                    result['deferred_quota'] = deferred
                candy.legacy.save_private(path, result)
                out.append(result)
                if result.get('stopped') and result['stopped'] not in ('transient_model_rate_limit', 'confirmed_model_quota_exhausted'):
                    stop_reason = result['stopped']
            return out
        def apply_fresh(account, results):
            limited = results[0].get('limited_audio')
            change = {'id': account['id']}
            try:
                if isolation and astra_candy and results[0]['state'] == 'healthy':
                    def validate_restore(current):
                        return isolator.check_restore(account, current, key, state_dir, results[0])
                    change = apply_account(account, results, key, run_dir, restore_check=validate_restore)
                elif limited and results[0]['state'] == 'inconclusive':
                    change = {'id': account['id'], 'applied': False,
                              'skipped': results[0].get('skipped') or 'incomplete_probe_set'}
                else:
                    change = apply_account(account, results, key, run_dir)
                should_check = not limited or change.get('applied') or change.get('skipped') == 'unchanged'
                if isolation and should_check and not change.get('error'):
                    # Reconcile existing degradation even on skips. Only fresh proof can release an account.
                    options = {}
                    if astra_candy:
                        options['observed'] = account
                        options['restore_result'] = results[0] if change.get('applied') else {}
                    change['isolation'] = isolator.reconcile_account(account['id'], key, state_dir, run_dir, **options)
                    if change['isolation'].get('skipped') in (
                            'concurrent_account_change', 'isolation_marker_conflict',
                            'isolation_membership_changed', 'isolation_groups_unavailable',
                            'isolation_restore_needs_confirmation'):
                        change['error'] = change['isolation']['skipped']
            except Exception as exc:
                # A later group failure must not erase a confirmed policy receipt.
                change['error'] = type(exc).__name__
            summary['changes'].append(change)
            verified = not change.get('error') and (
                change.get('applied') or change.get('skipped') == 'unchanged')
            if limited and verified:
                isolation_result = change['isolation']
                verified = isolation_result.get('applied') or isolation_result.get('skipped') in (
                    'unchanged', 'no_isolation_transition')
            retry_key = str(account['id'])
            if verified and retry_key in pending_retries:
                pending_retries.pop(retry_key)
                candy.legacy.save_private(retry_path, pending_retries)
            elif pending_only and not verified and any(r.get('total', 0) > 0 for r in results):
                pending_retries[retry_key] = pending_retry_record(account, results)
                candy.legacy.save_private(retry_path, pending_retries)
            for result in results:
                # Quota headers have their own token/proxy/freshness CAS and do not
                # depend on generation completion or a quality-policy mutation.
                try:
                    observed = result
                    if limited and result['state'] == 'inconclusive':
                        observed = {**result, 'samples': result['samples'][-1:]}
                    quota = candy.persist_quota_one(observed, key, run_dir)
                    if (result.get('limited_probe') and quota.get('updated') and quota.get('readback') == 'matched'
                            and result['samples'][-1].get('http_status') == '429'):
                        receipt = {name: value for name, value in quota['quota'].items()
                                   if name == 'codex_usage_updated_at' or name.startswith(('codex_5h_', 'codex_7d_',
                                                                                        'codex_primary_', 'codex_secondary_'))}
                        candy.legacy.save_private(limited_dir / f"{account['id']}.json",
                                                  {**result['limited_probe'], 'quota': receipt})
                    summary['quota_updates'].append(quota)
                except Exception as exc:
                    summary['quota_updates'].append({'id': account['id'], 'error': type(exc).__name__})
            # Preserve the previously authorized narrow native recovery proof; borrowed success is never evidence.
            complete = [r for r in results if r.get('skipped') != 'unsupported_model']
            if verified and complete and all(complete_native(r) for r in complete):
                try:
                    summary['recoveries'].append(candy.recover_one(complete[-1], key, run_dir))
                except Exception as exc:
                    summary['recoveries'].append({'id': account['id'], 'error': type(exc).__name__})
            candy.legacy.save_private(run_dir / 'applied.json', summary)
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            jobs = {pool.submit(task, account): account for account in selected}
            for job in concurrent.futures.as_completed(jobs):
                results = job.result()
                summary['results'].extend(results)
                # Apply immediately, so a long full-pool bootstrap cannot stale the early CAS evidence.
                if apply:
                    apply_fresh(jobs[job], results)
                candy.legacy.save_private(run_dir / 'result.json', summary)
        if apply:
            try:
                verified_ids = {c['id'] for c in summary['changes'] if not c.get('error')
                                and (c.get('applied') or c.get('skipped') == 'unchanged')}
                routing_results = [r for r in summary['results'] if r['id'] in verified_ids]
                summary['routing'] = (isolator.disable_routing(key, run_dir) if isolation else
                    update_routing(candy.inventory(), routing_results, key, run_dir,
                                                   pending_only=pending_only, partial=bool(account_ids),
                                                   observed_account_ids={r['id'] for r in summary['results'] if r.get('samples')}))
            except Exception as exc:
                summary['routing'] = {'updated': False, 'error': type(exc).__name__}
        summary['completed_at'] = candy.utcnow()
        candy.legacy.save_private(run_dir / ('applied.json' if apply else 'result.json'), summary)
        prune_old_run_dirs(state_dir / 'candy-runs')
        output = compact(summary)
        if isolation:
            output['route_mode'] = 'isolate'
        if history_path is not None:
            history.append({'at': summary['at'], **output})
            candy.legacy.save_private(history_path, history[-96:])
        candy.legacy.save_private(last_path, summary)
        print(json.dumps(output, sort_keys=True), flush=True)
        if (output['apply_errors'] or output['skipped_concurrent'] or output['recovery_errors']
                or output['quota_errors'] or output['limited_schedule_errors'] or (summary.get('routing') or {}).get('error')):
            raise RuntimeError('borrow cycle operations need reconciliation')
        return summary
