<template>
  <AppLayout :title="t('loadBalancer.title')">
    <template #actions>
      <RefreshButton :label="t('loadBalancer.refresh')" :disabled="loading || refreshing" @click="refresh" />
    </template>
    <div class="space-y-6" data-testid="load-balancer">
      <p v-if="error" role="alert" class="rounded-2xl bg-surface-2 p-4 text-sm text-[var(--ritel-danger)]">{{ error }} <button class="underline" @click="load">{{ t('loadBalancer.retry') }}</button></p>
      <p v-if="!state && loading" role="status">{{ t('loadBalancer.loading') }}</p>
      <section v-if="state && !state.configured" class="card space-y-3 p-6" data-testid="controller-unconfigured"><AppHeading as="h2" variant="section" class="text-lg font-semibold">{{ t('loadBalancer.setupTitle') }}</AppHeading><p class="text-sm text-muted">{{ t('loadBalancer.setupHint') }}</p><a class="text-[var(--ritel-primary)] underline" href="https://github.com/ranxi2001/sub2api/blob/production/docs/load-balancer.md" target="_blank" rel="noopener noreferrer">{{ t('loadBalancer.setupDocs') }}</a></section>
      <template v-if="state?.configured">
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div v-for="(card, index) in summary" :key="card.label" class="card min-w-0 p-5 [overflow-wrap:anywhere]" :class="{ 'card-tone-primary': index === 0 }"><p class="text-xs text-muted">{{ card.label }}</p><p class="ritel-number-display mt-2 text-2xl tabular-nums">{{ card.value }}</p></div>
        </div>
        <SegmentedControl v-model="tab" :options="tabs.map(value => ({ value, label: t('loadBalancer.tabs.' + value) }))" :label="t('loadBalancer.title')" test-id-prefix="lb-tab" />
        <section v-if="activeDrain?.drain_progress && ['tasks', 'upgrades', 'routing'].includes(tab)" class="card space-y-3 p-5 text-sm" data-testid="drain-progress">
          <div class="flex flex-wrap items-center gap-2">
            <AppHeading as="h2" variant="section" class="font-semibold">{{ t('loadBalancer.drainProgress', { node: nodeName(activeDrain.drain_progress.node_id) }) }}</AppHeading>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.loadBalancerDrain" :user-id="auth.user?.id" />
          </div>
          <p class="tabular-nums" aria-live="polite">{{ t('loadBalancer.drainProgressValues', { active: activeDrain.drain_progress.active_requests ?? '—', waited: activeDrain.drain_progress.waited_seconds, round: activeDrain.drain_progress.round, remaining: activeDrain.drain_progress.remaining_seconds }) }}</p>
          <template v-if="activeDrain.state === 'drain_timeout_waiting'">
            <p class="text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.timeoutHint') }}</p>
            <div v-if="canDecide(activeDrain)" class="flex flex-wrap gap-2">
              <button class="btn btn-primary" @click="decideDrain(activeDrain, 'continue')">{{ t('loadBalancer.extendDrain') }}</button>
              <button v-if="activeDrain.kind === 'upgrade'" class="btn btn-secondary text-[var(--ritel-orange-deep)]" :disabled="activeDrain.drain_progress.active_requests == null" @click="askForce(activeDrain)">{{ t('loadBalancer.forceAfterTimeout') }}</button>
              <button class="btn btn-secondary" @click="decideDrain(activeDrain, 'abort')">{{ t('loadBalancer.abortDrain') }}</button>
            </div>
            <p v-else-if="activeDrain.cancel_requested">{{ t('loadBalancer.cancelling') }}</p>
          </template>
        </section>
        <section v-if="tab === 'overview'" class="space-y-5">
          <div class="card p-5"><AppHeading as="h2" variant="section" class="font-semibold">{{ t('loadBalancer.topology') }} · {{ state.site_id }}</AppHeading><p class="mt-2 text-xs text-muted">{{ t('loadBalancer.topologyHint') }}</p><div class="mt-5 grid gap-4 lg:grid-cols-3"><article v-for="node in state.nodes" :key="node.id" class="rounded-2xl p-4 bg-surface-2"><div class="flex items-center justify-between gap-3"><strong>{{ node.name }}</strong><span :class="healthClass(node)">{{ healthLabel(node) }}</span></div><p class="mt-2 text-xs text-muted">{{ node.region || '—' }} · {{ node.role }}</p><p class="mt-3 text-sm">v{{ node.telemetry.version || '—' }} <code class="ml-1 text-xs text-muted">{{ node.telemetry.commit?.slice(0, 8) }}</code></p><div class="mt-4 flex gap-3 text-xs"><span>{{ t('loadBalancer.database') }} {{ dependencyLabel(node.telemetry.database?.ok) }}</span><span>{{ t('loadBalancer.cache') }} {{ dependencyLabel(node.telemetry.redis?.ok) }}</span></div><svg v-if="sparkline(node.id)" class="mt-4 h-10 w-full text-primary-500" viewBox="0 0 240 40" role="img" :aria-label="t('loadBalancer.latencyTrend')"><polyline :points="sparkline(node.id)" fill="none" stroke="currentColor" stroke-width="2" /></svg></article></div></div>
          <div class="card overflow-x-auto"><table class="ops-rows w-full text-left text-sm"><thead class="bg-surface-2 text-xs text-muted"><tr><th class="p-4">{{ t('loadBalancer.node') }}</th><th class="p-4">{{ t('loadBalancer.cpu') }}</th><th class="p-4">{{ t('loadBalancer.memory') }}</th><th class="p-4">{{ t('loadBalancer.disk') }}</th><th class="p-4">{{ t('loadBalancer.requests') }}</th><th class="p-4">{{ t('loadBalancer.sampleTime') }}</th></tr></thead><tbody><tr v-for="n in state.nodes" :key="n.id"><td :data-label="t('loadBalancer.node')" class="p-4">{{ n.name }}</td><td :data-label="t('loadBalancer.cpu')" class="p-4">{{ number(n.telemetry.process_cpu_percent) }}%</td><td :data-label="t('loadBalancer.memory')" class="p-4">{{ bytes(n.telemetry.process_memory_bytes) }}</td><td :data-label="t('loadBalancer.disk')" class="p-4">{{ bytes(n.telemetry.disk_free_bytes) }} / {{ bytes(n.telemetry.disk_total_bytes) }}</td><td :data-label="t('loadBalancer.requests')" class="p-4">{{ n.telemetry.traffic?.available ? n.telemetry.traffic.requests : '—' }} <span v-if="n.telemetry.traffic?.truncated">{{ t('loadBalancer.truncated') }}</span></td><td :data-label="t('loadBalancer.sampleTime')" class="p-4">{{ time(n.telemetry.sampled_at) }}</td></tr></tbody></table></div>
        </section>
        <section v-if="tab === 'routing' || tab === 'upgrades'" class="card space-y-3 p-5" data-testid="maintenance-setup">
          <AppHeading as="h2" variant="section" class="flex items-center gap-2 font-semibold">{{ t('loadBalancer.maintenanceSetup') }}<NewFeatureBadge v-if="state.worker_management" :notice-id="NEW_FEATURE_NOTICES.loadBalancerWorkerManagement" :user-id="auth.user?.id" /></AppHeading>
          <p class="text-sm" role="status">{{ t('loadBalancer.' + setupMessage) }}</p>
          <template v-if="state.worker_management">
            <p v-if="state.controller_version" class="text-sm">{{ t('loadBalancer.controllerVersion', { version: state.controller_version }) }}</p>
            <ul class="text-sm">
              <li v-for="n in state.nodes" :key="n.id">{{ n.name }} · {{ n.telemetry.worker_version ? t('loadBalancer.workerVersion', { version: n.telemetry.worker_version }) : t('loadBalancer.workerMissing') }}</li>
            </ul>
            <div class="flex flex-wrap items-center gap-2">
              <label class="text-sm">{{ t('loadBalancer.workerRelease') }}
                <select v-model="workerVersion" class="input min-w-36" :disabled="busy"><option v-for="r in releases" :key="r.version" :value="r.version">v{{ r.version }}</option></select>
              </label>
              <button class="btn btn-secondary" :disabled="busy || !workerVersion" @click="ask('sync_workers', allNodeIds)">{{ t('loadBalancer.syncWorkers') }}</button>
              <button class="btn btn-secondary" :disabled="busy || readyCount < 2" @click="ask('check_ingress', allNodeIds)">{{ t('loadBalancer.checkIngress') }}</button>
            </div>
          </template>
          <a v-else-if="!state.routing_enabled" class="text-sm text-[var(--ritel-primary)] underline" href="https://github.com/ranxi2001/sub2api/blob/production/docs/load-balancer.md#package-enrollment" target="_blank" rel="noopener noreferrer">{{ t('loadBalancer.enrollmentHelp') }}</a>
        </section>
        <section v-if="tab === 'routing'" class="space-y-4">
          <p class="rounded-2xl bg-[var(--ritel-blue-container)] p-4 text-sm text-[var(--ritel-on-blue-container)]">{{ t('loadBalancer.drainHint') }}</p>
          <article v-for="n in state.nodes" :key="n.id" class="card flex flex-wrap items-center justify-between gap-4 p-5"><div><AppHeading as="h2" variant="section" class="font-semibold">{{ n.name }} <span class="ml-2 text-xs" :class="healthClass(n)">{{ healthLabel(n) }}</span></AppHeading><p class="mt-2 text-sm text-muted">{{ t('loadBalancer.active') }}: {{ n.telemetry.active_requests ?? '—' }} · {{ t('loadBalancer.qps') }}: {{ number(n.telemetry.traffic?.available ? n.telemetry.traffic.qps : undefined) }}</p><p v-if="nodeProblem(n)" class="mt-2 text-xs text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.' + nodeProblem(n)) }}</p></div><div class="flex gap-2"><button class="btn btn-secondary" :disabled="busy || !state.routing_enabled || !isEligibleNode(n) || !!n.telemetry.maintenance || readyCount < 2" @click="ask('drain', [n.id])">{{ t('loadBalancer.drain') }}</button><button class="btn btn-primary" :disabled="busy || n.stale || (!n.telemetry.maintenance && !withdrawn(n.id))" @click="ask('resume', [n.id])">{{ t('loadBalancer.resume') }}</button></div></article>
        </section>
        <section v-if="tab === 'upgrades'" class="card space-y-5 p-5">
          <AppHeading as="h2" variant="section" class="text-lg font-semibold">{{ t('loadBalancer.rollingUpgrade') }}</AppHeading>
          <p class="text-sm text-muted">{{ t('loadBalancer.upgradeHint') }}</p>
          <div class="flex flex-wrap items-end gap-3">
            <label class="space-y-1 text-sm"><span class="block">{{ t('loadBalancer.targetVersion') }}</span><select v-model="version" class="input min-w-52" :disabled="busy"><option value="">{{ t('loadBalancer.selectVersion') }}</option><option v-for="r in releases" :key="r.version" :value="r.version">v{{ r.version }}</option></select></label>
            <div v-if="supportsDrainOptions" class="space-y-1 text-sm">
              <div class="flex items-center gap-2">
                <label for="lb-drain-timeout">{{ t('loadBalancer.drainTimeout') }}</label>
                <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.loadBalancerDrain" :user-id="auth.user?.id" />
              </div>
              <input id="lb-drain-timeout" v-model.number="drainTimeout" type="number" min="10" max="3600" step="1" class="input w-32" :disabled="busy" :aria-invalid="!validTimeout" @input="drainTimeoutChanged = true" />
              <p class="text-xs" :class="validTimeout ? 'text-muted' : 'text-[var(--ritel-danger)]'">{{ t(validTimeout ? 'loadBalancer.drainTimeoutRange' : 'loadBalancer.errors.invalid_drain_timeout') }}</p>
            </div>
            <RefreshButton :label="t('loadBalancer.releaseRefresh')" :disabled="catalogLoading" @click="loadReleases" />
          </div>
          <div v-if="state.worker_management && version" class="space-y-2">
            <button class="btn btn-secondary" :disabled="busy" @click="ask('schema_preview', allNodeIds)">{{ t('loadBalancer.checkDatabase') }}</button>
            <p v-if="managedUpgrade && !autoMigrations && !completePreview" role="alert" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.checkAllNodesForUpgrade') }}</p>
            <p v-if="legacyCleanPreview" role="alert" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.updateMigrationController') }}</p>
            <div v-if="schemaPreview?.schema_plan" class="text-sm">
              <p>{{ t(schemaPreview.schema_plan.pending.length ? 'loadBalancer.pendingSchema' : 'loadBalancer.databaseReady', { count: schemaPreview.schema_plan.pending.length }) }}</p>
              <ul v-if="schemaPreview.schema_plan.pending.length" class="my-2 list-inside list-disc"><li v-for="file in schemaPreview.schema_plan.pending" :key="file">{{ file }}</li></ul>
              <button v-if="schemaPreview.schema_plan.pending.length" class="btn btn-secondary" :disabled="busy || !state.migration_write_enabled" @click="ask('schema_apply', allNodeIds)">{{ t('loadBalancer.prepareDatabase') }}</button>
              <p v-if="schemaPreview.schema_plan.pending.length && !state.migration_write_enabled" role="status" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.migrationWriteDisabled') }}</p>
            </div>
          </div>
          <p v-if="catalogError" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ catalogError }}</p>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-semibold">{{ t('loadBalancer.targetNodes') }}</h3>
            <div class="flex gap-2">
              <button class="btn btn-secondary" :disabled="busy || !eligibleNodes.length" @click="selectEligibleNodes">{{ t('loadBalancer.selectEligibleNodes') }}</button>
              <button class="btn btn-secondary" :disabled="busy || !selection.length" @click="selection = []">{{ t('loadBalancer.clearSelection') }}</button>
            </div>
          </div>
          <fieldset :disabled="busy" :aria-label="t('loadBalancer.targetNodes')" class="space-y-3">
            <label v-for="n in state.nodes" :key="n.id" class="flex flex-wrap items-center gap-3 rounded-2xl p-3 bg-surface-2"><input v-model="selection" type="checkbox" :value="n.id" :disabled="!isEligibleNode(n)" /><span>{{ n.name }}</span><span class="text-xs text-muted">v{{ n.telemetry.version || '—' }} · {{ n.role }}</span><span v-if="nodeProblem(n)" class="text-xs text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.' + nodeProblem(n)) }}</span></label>
          </fieldset>
          <button class="btn btn-primary" :disabled="busy || !validTimeout || !state.routing_enabled || !version || !selection.length || readyCount < 2 || upgradeBlocked(false)" @click="ask('upgrade', selection)">{{ t('loadBalancer.startUpgrade') }}</button>
          <div class="flex flex-wrap items-center gap-2">
            <button class="btn btn-secondary text-[var(--ritel-orange-deep)] hover:bg-[var(--ritel-orange-container)]" :disabled="busy || !version || !selection.length || upgradeBlocked(true)" @click="ask('force_upgrade', selection)">{{ t('loadBalancer.forceUpgrade') }}</button>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.loadBalancerForceUpgrade" :user-id="auth.user?.id" />
          </div>
          <p class="text-xs text-muted">{{ t('loadBalancer.migrationHint') }}</p>
        </section>
        <section v-if="tab === 'network'" class="space-y-4"><p class="text-sm text-muted">{{ t('loadBalancer.networkHint') }}</p><div class="card overflow-x-auto"><table class="ops-rows w-full text-left text-sm"><thead class="bg-surface-2"><tr><th class="p-4">{{ t('loadBalancer.node') }}</th><th class="p-4">{{ t('loadBalancer.healthLatency') }}</th><th class="p-4">{{ t('loadBalancer.databaseLatency') }}</th><th class="p-4">{{ t('loadBalancer.redisLatency') }}</th><th class="p-4">{{ t('loadBalancer.networkRates') }}</th><th class="p-4">{{ t('loadBalancer.peers') }}</th></tr></thead><tbody><tr v-for="n in state.nodes" :key="n.id"><td :data-label="t('loadBalancer.node')" class="p-4">{{ n.name }} <span v-if="n.stale" class="text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.stale') }}</span></td><td :data-label="t('loadBalancer.healthLatency')" class="p-4">{{ ms(n.telemetry.http_ms) }}</td><td :data-label="t('loadBalancer.databaseLatency')" class="p-4">{{ ms(n.telemetry.database?.ms) }}</td><td :data-label="t('loadBalancer.redisLatency')" class="p-4">{{ ms(n.telemetry.redis?.ms) }}</td><td :data-label="t('loadBalancer.networkRates')" class="p-4">{{ bytes(n.telemetry.receive_bytes_per_second) }}/s ↓ · {{ bytes(n.telemetry.send_bytes_per_second) }}/s ↑</td><td :data-label="t('loadBalancer.peers')" class="p-4"><div v-for="p in n.telemetry.peers" :key="p.id">{{ p.id }} · {{ p.ok ? ms(p.tcp_ms) : t('loadBalancer.unreachable') }}</div><span v-if="!n.telemetry.peers?.length">{{ t('loadBalancer.noPeers') }}</span></td></tr></tbody></table></div></section>
        <section v-if="tab === 'dependencies'" class="space-y-4"><p class="text-sm text-muted">{{ t('loadBalancer.dependenciesHint') }}</p><div v-for="n in state.nodes" :key="n.id" class="card p-5"><AppHeading as="h2" variant="section" class="font-semibold">{{ n.name }}</AppHeading><div class="mt-4 grid gap-5 md:grid-cols-2"><div><h3 class="mb-2 text-sm font-medium">PostgreSQL · {{ dependencyLabel(n.telemetry.database?.ok) }}</h3><dl class="grid grid-cols-2 gap-2 text-sm"><dt class="text-muted">{{ t('loadBalancer.role') }}</dt><dd>{{ n.telemetry.database?.role || '—' }}</dd><dt class="text-muted">{{ t('loadBalancer.dbConnections') }}</dt><dd>{{ n.telemetry.database?.connections ?? '—' }} / {{ n.telemetry.database?.active ?? '—' }} / {{ n.telemetry.database?.lock_waiting ?? '—' }}</dd><dt class="text-muted">{{ t('loadBalancer.replayAge') }}</dt><dd>{{ number(n.telemetry.database?.replay_age_seconds ?? undefined) }} s</dd><dt class="text-muted">{{ t('loadBalancer.appPoolLimit') }}</dt><dd>{{ n.telemetry.database?.pool_limit ?? '—' }}</dd></dl></div><div><h3 class="mb-2 text-sm font-medium">Redis · {{ dependencyLabel(n.telemetry.redis?.ok) }}</h3><dl class="grid grid-cols-2 gap-2 text-sm"><dt class="text-muted">{{ t('loadBalancer.role') }}</dt><dd>{{ n.telemetry.redis?.role || '—' }} {{ n.telemetry.redis?.replication_link || '' }}</dd><dt class="text-muted">{{ t('loadBalancer.memory') }}</dt><dd>{{ bytes(n.telemetry.redis?.used_memory) }} / {{ bytes(n.telemetry.redis?.maxmemory) }}</dd><dt class="text-muted">{{ t('loadBalancer.redisClients') }}</dt><dd>{{ n.telemetry.redis?.connected_clients ?? '—' }} / {{ n.telemetry.redis?.blocked_clients ?? '—' }}</dd><dt class="text-muted">{{ t('loadBalancer.evictions') }}</dt><dd>{{ n.telemetry.redis?.evicted_keys ?? '—' }}</dd><dt class="text-muted">{{ t('loadBalancer.hitRate') }}</dt><dd>{{ hitRate(n) }}</dd></dl></div></div></div></section>
        <section v-if="tab === 'tasks'" class="space-y-4">
          <p v-if="!state.tasks.length" class="text-muted">{{ t('loadBalancer.noTasks') }}</p>
          <article v-for="task in state.tasks" :key="task.id" class="card p-5">
            <div class="flex flex-wrap justify-between gap-3">
              <AppHeading as="h2" variant="section" class="font-semibold">{{ t('loadBalancer.actions.' + task.kind) }} {{ task.version ? 'v'+task.version : '' }}</AppHeading>
              <span class="text-sm">{{ phase(task.state) }}</span>
            </div>
            <p class="mt-2 break-all text-xs text-muted">{{ time(task.created_at) }} · {{ task.node_ids.join(', ') }} <code v-if="task.target_commit">· {{ task.target_commit }}</code></p>
            <p v-if="task.schema_plan?.pending.length" class="mt-2 break-all text-sm">{{ t('loadBalancer.pendingSchema', { count: task.schema_plan.pending.length }) }} {{ task.schema_plan.pending.join(', ') }}</p>
            <p v-if="task.schema_plan?.applied?.length" class="mt-2 break-all text-sm">{{ t('loadBalancer.appliedSchema') }} {{ task.schema_plan.applied.join(', ') }}</p>
            <p v-for="result in task.drain_results" :key="result.node_id" class="mt-2 text-sm tabular-nums">
              {{ nodeName(result.node_id) }} · {{ t('loadBalancer.outcome.' + result.outcome) }} · {{ result.waited_seconds }} s · {{ t('loadBalancer.active') }}: {{ result.active_requests ?? '—' }}
            </p>
            <div v-if="task.error" role="alert" class="mt-3 text-sm text-[var(--ritel-danger)]">
              <p>{{ taskError(task.error) }}</p>
              <details class="mt-1"><summary>{{ t('loadBalancer.errorDetails') }}</summary><code>{{ task.error }}</code></details>
              <button class="btn btn-secondary mt-2" @click="continueSetup(task)">{{ t('loadBalancer.backToSetup') }}</button>
            </div>
            <button v-if="(task.state === 'interrupted' || task.recovery === 'manual_recovery_required') && !task.reconciled_at" class="btn btn-secondary mt-3" :disabled="sending" @click="reconcile(task)">{{ t('loadBalancer.reconcile') }}</button>
            <button v-if="task.state === 'complete' && ['sync_workers', 'check_ingress', 'schema_preview', 'schema_apply'].includes(task.kind)" class="btn btn-secondary mt-2" @click="continueSetup(task)">{{ t('loadBalancer.continueSetup') }}</button>
            <p v-if="task.recovery" class="mt-2 text-sm">{{ t('loadBalancer.recovery') }}: {{ task.recovery }}</p>
            <ol class="mt-4 space-y-2 pl-4 text-sm">
              <li v-for="(step, i) in task.steps" :key="i"><span class="text-muted">{{ time(step.at) }}</span> · {{ step.node_id }} · {{ phase(step.phase) }}</li>
            </ol>
            <button v-if="!terminal.has(task.state) && task.state !== 'drain_timeout_waiting'" class="btn btn-secondary mt-4" :disabled="task.cancel_requested || sending" @click="cancel(task)">{{ task.cancel_requested ? t('loadBalancer.cancelling') : t('loadBalancer.cancel') }}</button>
          </article>
        </section>
      </template>
      <BaseDialog :show="!!confirmation" :title="t('loadBalancer.confirmTitle')" @close="confirmation = null">
        <p v-if="autoMigrations && ['upgrade', 'force_upgrade'].includes(confirmation?.kind || '')" role="alert" class="mb-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.autoApplyMigrations') }}</p><p v-if="confirmation?.apply_migrations" role="alert" class="mb-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.upgradeSchemaWarning') }}</p><p v-if="confirmation?.apply_migrations && confirmation.preview_id" class="mb-3 break-all text-xs">{{ t('loadBalancer.pendingSchema', { count: schemaPreview?.schema_plan?.pending.length ?? 0 }) }} <code>{{ schemaPreview?.schema_plan?.pending.join(', ') }}</code></p>
        <p v-if="['upgrade', 'schema_apply'].includes(confirmation?.kind || '') && supportsDrainOptions && state?.worker_management && (previewNeedsMigrations || confirmation?.kind === 'schema_apply') && state.migration_write_enabled !== true" role="alert" class="mb-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.migrationWriteDisabled') }}</p>
        <label v-if="(confirmation?.kind === 'schema_apply' || manualUpgradeConfirmation) && supportsDrainOptions && state?.worker_management && (previewNeedsMigrations || confirmation?.kind === 'schema_apply') && state.migration_write_enabled === true" class="mb-3 flex items-start gap-2 text-sm"><input :checked="confirmation?.apply_migrations === true" @change="setMigrationAuthorization" data-testid="authorize-migration-write" type="checkbox" /><span>{{ t('loadBalancer.authorizeMigrationWrite') }}</span></label>
        <p class="text-sm">{{ confirmation ? t('loadBalancer.confirmAction', { action: t('loadBalancer.actions.'+confirmation.kind), nodes: confirmation.node_ids.map(id => state?.nodes.find(n => n.id === id)?.name || id).join(', '), version: confirmation.version || '' }) : '' }}</p><p v-if="confirmation?.kind === 'schema_apply'" role="alert" class="mt-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.schemaWarning') }}</p><p v-if="confirmation?.kind === 'sync_workers'" class="mt-3 text-sm">{{ t('loadBalancer.syncHint') }}</p><p v-if="confirmation?.kind === 'force_upgrade'" role="alert" class="mt-3 rounded-2xl bg-[var(--ritel-orange-container)] p-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('loadBalancer.forceUpgradeWarning') }}</p><p class="mt-3 text-sm text-muted">{{ t('loadBalancer.confirmHint') }}</p><template #footer><button class="btn btn-secondary" :disabled="sending" @click="confirmation = null">{{ t('loadBalancer.close') }}</button><button class="btn btn-primary" :disabled="sending || ((confirmation?.kind === 'schema_apply' || manualUpgradeConfirmation) && supportsDrainOptions && state?.worker_management && (previewNeedsMigrations || confirmation?.kind === 'schema_apply') && confirmation?.apply_migrations !== true)" @click="submit">{{ t('loadBalancer.confirm') }}</button></template>
      </BaseDialog>
      <BaseDialog :show="!!forceDrainTask" :title="t('loadBalancer.forceDrainTitle')" @close="forceDrainTask = null">
        <p class="text-sm" role="alert">{{ t('loadBalancer.forceDrainWarning', { node: nodeName(forceDrainTask?.node_id || '') }) }}</p>
        <template #footer><button class="btn btn-secondary" :disabled="sending" @click="forceDrainTask = null">{{ t('loadBalancer.close') }}</button><button class="btn btn-primary bg-amber-600" data-testid="confirm-force-drain" :disabled="!forceStillCurrent" @click="confirmForceDrain">{{ t('loadBalancer.forceAfterTimeout') }}</button></template>
      </BaseDialog>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { getClusterState, getClusterReleases, refreshCluster, createClusterTask, cancelClusterTask, reconcileClusterTask, decideClusterDrain, type ClusterState, type ClusterRelease, type GatewayNode, type ClusterTask, type TaskKind, type ClusterTaskInput, type DrainDecision, type DrainTarget } from '@/api/admin/loadBalancer'
const { t, te } = useI18n()
const auth = useAuthStore()
const state = ref<ClusterState | null>(null)
const error = ref(''), catalogError = ref('')
const loading = ref(false), refreshing = ref(false), catalogLoading = ref(false), sending = ref(false)
const tabs = ['overview', 'routing', 'upgrades', 'network', 'dependencies', 'tasks'] as const
const tab = ref<typeof tabs[number]>('overview')
const releases = ref<ClusterRelease[]>([]), version = ref(''), selection = ref<string[]>([])
const drainTimeout = ref(300), drainTimeoutChanged = ref(false)
const supportsDrainOptions = computed(() => state.value?.drain_timeout_seconds != null)
const validTimeout = computed(() => !supportsDrainOptions.value || (Number.isInteger(drainTimeout.value) && drainTimeout.value >= 10 && drainTimeout.value <= 3600))
const forceDrainTask = ref<(DrainTarget & { id: string }) | null>(null)
const schemaPreview = computed(() => {
  const latest = state.value?.tasks.find(task => task.version === version.value && task.kind === 'schema_preview')
  return latest?.kind === 'schema_preview' && latest.state === 'complete' ? latest : undefined
})
const workerVersion = ref('')
const allNodeIds = computed(() => state.value?.nodes.map(n => n.id) || [])
const confirmation = ref<ClusterTaskInput | null>(null)
const managedUpgrade = computed(() => supportsDrainOptions.value && !!state.value?.worker_management)
const supportsInlinePreview = computed(() => state.value?.supports_inline_migration_preview === true)
const autoMigrations = computed(() => managedUpgrade.value && supportsInlinePreview.value && state.value?.migration_write_enabled === true)
const previewNeedsMigrations = computed(() => !!schemaPreview.value?.schema_plan?.pending.length)
const coversSite = (ids: string[]) => ids.length === allNodeIds.value.length && allNodeIds.value.every(id => ids.includes(id))
const completePreview = computed(() => !!schemaPreview.value?.id && !!schemaPreview.value.schema_plan &&
  schemaPreview.value.schema_plan.preview_match !== false && coversSite(schemaPreview.value.node_ids))
// v2.29.6 accepts a preview reference only with an explicit migration write.
const legacyCleanPreview = computed(() => managedUpgrade.value && !supportsInlinePreview.value && completePreview.value && !previewNeedsMigrations.value)
function upgradeBlocked(force: boolean) {
  if (!managedUpgrade.value) return false
  if (autoMigrations.value) return previewNeedsMigrations.value && !coversSite(selection.value)
  if (!completePreview.value || legacyCleanPreview.value) return true
  if (force && !supportsInlinePreview.value) return true
  return previewNeedsMigrations.value && (!state.value?.migration_write_enabled || !coversSite(selection.value))
}
const manualUpgradeConfirmation = computed(() => ['upgrade', 'force_upgrade'].includes(confirmation.value?.kind || '') && !autoMigrations.value)
const activeDrain = computed(() => state.value?.tasks.find(task => task.drain_progress && ['draining', 'drain_timeout_waiting'].includes(task.state)))
const terminal = new Set(['complete', 'failed', 'cancelled', 'interrupted'])
const selectionInitialized = ref(false)
const busy = computed(() => sending.value || !!error.value || !!state.value?.tasks.some(task => !terminal.has(task.state) || ((task.state === 'interrupted' || task.recovery === 'manual_recovery_required') && !task.reconciled_at)))
const readyCount = computed(() => state.value?.nodes.filter(n => !n.stale && n.telemetry.ready && !n.telemetry.maintenance).length || 0)
const eligibleNodes = computed(() => state.value?.nodes.filter(isEligibleNode) || [])
const summary = computed(() => [
  { label: t('loadBalancer.readyNodes'), value: `${readyCount.value} / ${state.value?.nodes.length || 0}` },
  { label: t('loadBalancer.active'), value: state.value?.nodes.reduce((n, x) => n + (x.telemetry.active_requests || 0), 0) ?? '—' },
  { label: t('loadBalancer.versions'), value: new Set(state.value?.nodes.map(n => n.telemetry.version).filter(Boolean)).size },
  { label: t('loadBalancer.site'), value: state.value?.site_id || '—' },
])
const time = (value?: number) => value ? formatTimestamp(value * 1000) : '—'
const number = (value?: number) => value != null && Number.isFinite(value) ? value.toFixed(1) : '—'
const ms = (value?: number) => value != null ? `${number(value)} ms` : '—'
function bytes(value?: number) { return value == null ? '—' : value >= 1024**3 ? `${(value/1024**3).toFixed(1)} GiB` : `${(value/1024**2).toFixed(1)} MiB` }
function healthLabel(n: GatewayNode) { return t('loadBalancer.'+(n.stale ? 'stale' : n.telemetry.maintenance ? 'drained' : n.telemetry.ready ? 'ready' : 'unhealthy')) }
function healthClass(n: GatewayNode) { return !n.stale && n.telemetry.ready ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-orange-deep)]' }
function withdrawn(id: string) { return !!state.value?.nodes.some(n => n.telemetry.ingress?.excluded?.includes(id)) }
function nodeProblem(n: GatewayNode) {
  if (n.stale) return 'nodeStale'
  if (!n.telemetry.health || !n.telemetry.ready && !n.telemetry.maintenance) return 'nodeOffline'
  if (!n.telemetry.traffic_control) return 'unsupportedDrain'
  if (n.telemetry.management_mode === 'snapshot_only') return 'nodeReadOnly'
  return ''
}
function isEligibleNode(n: GatewayNode) { return !nodeProblem(n) && n.telemetry.ready && !n.telemetry.maintenance && !withdrawn(n.id) }
const setupMessage = computed(() => {
  if (readyCount.value < 2) return 'needSecondNode'
  if (state.value?.routing_enabled) return 'routingAvailable'
  if (state.value?.worker_management) return 'checkRoutingFirst'
  if (state.value?.nodes.some(n => n.telemetry.management_mode === 'snapshot_only')) return 'legacyReadOnly'
  return 'legacyRouting'
})
function taskError(code: string) {
  const key = 'loadBalancer.errors.' + code
  return te(key) ? t(key) : t('loadBalancer.taskNeedsAttention')
}
function dependencyLabel(ok?: boolean) { return ok == null ? '—' : t('loadBalancer.'+(ok ? 'ready' : 'unhealthy')) }
function phase(value: string) { const key = 'loadBalancer.phases.'+value; return te(key) ? t(key) : value }
function hitRate(n: GatewayNode) { const r = n.telemetry.redis; const hits = r?.keyspace_hits, misses = r?.keyspace_misses; return hits != null && misses != null && hits + misses > 0 ? `${(hits*100/(hits+misses)).toFixed(1)}%` : '—' }
function sparkline(id: string) { const points = state.value?.history?.map(h => h.nodes[id]?.http_ms).filter((v): v is number => v != null) || []; const max = Math.max(1, ...points); return points.map((v, i) => `${i*240/Math.max(1, points.length-1)},${38-v/max*34}`).join(' ') }
let stopped = false, timer: ReturnType<typeof setTimeout> | undefined
async function load() {
  if (loading.value) return
  loading.value = true
  try {
    state.value = await getClusterState()
    if (!drainTimeoutChanged.value && state.value.drain_timeout_seconds) drainTimeout.value = state.value.drain_timeout_seconds
    if (!selectionInitialized.value) {
      selection.value = eligibleNodes.value.map(n => n.id)
      selectionInitialized.value = true
    } else {
      selection.value = selection.value.filter(id => eligibleNodes.value.some(n => n.id === id))
    }
    if (error.value !== t('loadBalancer.checkAllNodesForUpgrade')) error.value = ''
  } catch { error.value = t('loadBalancer.loadFailed') } finally { loading.value = false }
}
async function poll() { await load(); if (!stopped) timer = setTimeout(poll, 5000) }
async function refresh() { refreshing.value = true; try { await refreshCluster(); await load() } catch { error.value = t('loadBalancer.loadFailed') } finally { refreshing.value = false } }
async function loadReleases() { catalogLoading.value = true; try { releases.value = await getClusterReleases(); if (!version.value && releases.value.length) version.value = releases.value[0].version; if (!workerVersion.value && releases.value.length) workerVersion.value = releases.value[0].version; catalogError.value = '' } catch { catalogError.value = t('loadBalancer.catalogFailed') } finally { catalogLoading.value = false } }
function selectEligibleNodes() { selection.value = eligibleNodes.value.map(n => n.id) }
function ask(kind: TaskKind, ids: string[]) {
  const request: NonNullable<typeof confirmation.value> = { id: crypto.randomUUID(), kind, node_ids: [...ids] }
  if (kind === 'sync_workers') request.version = workerVersion.value
  if (['upgrade', 'force_upgrade', 'schema_preview', 'schema_apply'].includes(kind)) request.version = version.value
  if (supportsDrainOptions.value && kind === 'upgrade') {
    if (!validTimeout.value) return
    request.drain_timeout_seconds = drainTimeout.value
  }
  if (managedUpgrade.value && (kind === 'upgrade' || kind === 'force_upgrade')) {
    if (upgradeBlocked(kind === 'force_upgrade')) return
    if (!autoMigrations.value && schemaPreview.value) {
      request.preview_id = schemaPreview.value.id
      request.apply_migrations = false
    }
  }
  if (kind === 'schema_apply') {
    request.apply_migrations = false
    if (!schemaPreview.value?.id) {
      error.value = t('loadBalancer.checkAllNodesForUpgrade')
      return
    }
    request.preview_id = schemaPreview.value.id
  }
  confirmation.value = request
}
function continueSetup(task: ClusterTask) {
  if (task.version && task.kind !== 'sync_workers') version.value = task.version
  tab.value = 'upgrades'
}
function setMigrationAuthorization(event: Event) {
  if (confirmation.value) confirmation.value.apply_migrations = (event.target as HTMLInputElement).checked
}
function nodeName(id: string) { return state.value?.nodes.find(node => node.id === id)?.name || id }
async function submit() {
  if (!confirmation.value || sending.value) return
  sending.value = true
  try { await createClusterTask(confirmation.value); confirmation.value = null; tab.value = 'tasks'; await load() } catch { error.value = t('loadBalancer.actionUnknown') } finally { sending.value = false }
}
async function reconcile(task: ClusterTask) { sending.value = true; try { await reconcileClusterTask(task.id); await load() } catch { error.value = t('loadBalancer.actionUnknown') } finally { sending.value = false } }
async function cancel(task: ClusterTask) { sending.value = true; try { await cancelClusterTask(task.id); await load() } catch { error.value = t('loadBalancer.actionUnknown') } finally { sending.value = false } }
function canDecide(task: ClusterTask) {
  return !sending.value && !error.value && !task.cancel_requested && !task.drain_decision && task.state === 'drain_timeout_waiting'
}
function askForce(task: ClusterTask) {
  const progress = task.drain_progress
  if (progress && task.kind === 'upgrade' && canDecide(task)) {
    forceDrainTask.value = { id: task.id, node_id: progress.node_id, round: progress.round }
  }
}
const forceStillCurrent = computed(() => {
  const target = forceDrainTask.value, task = activeDrain.value
  return !!target && !!task && task.id === target.id && task.kind === 'upgrade' && canDecide(task) &&
    task.drain_progress?.node_id === target.node_id && task.drain_progress.round === target.round && task.drain_progress.active_requests != null
})
async function decideDrain(task: ClusterTask, decision: DrainDecision) {
  if (!task.drain_progress || !canDecide(task)) return
  sending.value = true
  try {
    const { node_id, round } = task.drain_progress
    await decideClusterDrain(task.id, { node_id, round }, decision)
    await load()
  } catch { error.value = t('loadBalancer.decisionUnknown') } finally { sending.value = false }
}
async function confirmForceDrain() {
  if (!forceStillCurrent.value || !activeDrain.value) return
  forceDrainTask.value = null
  await decideDrain(activeDrain.value, 'force')
}
onMounted(() => { void poll(); void loadReleases() })
onBeforeUnmount(() => { stopped = true; if (timer) clearTimeout(timer) })
</script>

<style scoped>
@media (max-width: 760px) {
  .ops-rows, .ops-rows :deep(tbody) { display: block; }
  .ops-rows thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ops-rows :deep(tr) { display: grid; gap: 8px; padding: 16px; }
  .ops-rows :deep(tr:nth-child(even)) { border-radius: 20px; background: var(--ritel-surface-2); }
  .ops-rows td[data-label] { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 4px 10px; padding: 0; overflow-wrap: anywhere; }
  .ops-rows td::before { content: attr(data-label); color: var(--ritel-muted); }
  .ops-rows td > * { grid-column: 2; }
  .ops-rows td:has(details[open]) { display: block; }
  .ops-rows summary { min-height: 44px; }
}
</style>
