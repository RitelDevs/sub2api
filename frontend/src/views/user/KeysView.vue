<template>
  <AppLayout :show-page-title="false" appearance="prism" wide>
    <template v-if="selectedIds.length || listError" #activity>
      <ActivityIsland :label="activityLabel" :kind="activityKind" :detail="activityDetail" :emphasized="selectedIds.length > 0" :expandable="Boolean(listError || activityDetail)">
        <button v-if="listError" class="console-control" type="button" @click="retryKeys">{{ workbenchCopy.retry }}</button>
      </ActivityIsland>
    </template>
    <KeyWorkbench direction="prism" :rows="workbenchRows" :pelican-key-ids="pelicanKeyIds" :search="filterSearch"
      :selected-ids="selectedIds" :has-filters="hasWorkbenchFilters" :loading="loading" :loading-more="loadingMore || refreshing"
      :has-more="hasMoreKeys" :load-error="Boolean(listError)" :advanced="fullManagement"
      :usage-error="failedUsage.size > 0" @retry-usage="retryUsage"
      @update:search="updateWorkbenchSearch" @submit-search="applyPendingSearch" @toggle-selection="toggleWorkbenchSelection"
      @connect="onWorkbenchAction('connect', $event)" @edit="onWorkbenchAction('edit', $event)" @usage="onWorkbenchAction('usage', $event)"
      @clear-filters="clearWorkbenchFilters" @retry="retryKeys" @load-more="loadMoreKeys"
      @delete-pelican="onWorkbenchAction('delete-pelican', $event)"
      @create="showCreateModal = true" @toggle-advanced="toggleManagement">
      <template #notices>
        <UserKeyRiskNotices hide-when-empty />
        <section v-if="appStore.cachedPublicSettings?.teams_enabled === true && !authStore.isSimpleMode" :aria-label="t('teams.workspace.teamKeys')" class="inline-flex items-center gap-2">
          <RouterLink to="/teams?tab=keys" class="text-sm font-medium text-primary-700 hover:underline dark:text-primary-300" data-testid="team-keys-shortcut">
            {{ t('teams.workspace.teamKeys') }} →
          </RouterLink>
          <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamWorkspace" :user-id="authStore.user?.id" />
        </section>
      </template>
    </KeyWorkbench>
    <TablePageLayout v-if="managementVisible" open>
      <template #filters>
        <div class="keys-filters flex flex-col gap-3">
          <div class="keys-primary-filter-row flex items-center gap-2">
            <SearchInput :label="t('keys.searchPlaceholder')"
              v-model="filterSearch"
              :placeholder="t('keys.searchPlaceholder')"
              class="keys-search min-w-0 flex-1 sm:w-80 sm:flex-none"
              @search="applyPendingSearch"
            />
            <button
              type="button"
              class="btn btn-secondary keys-mobile-filter-btn shrink-0"
              :aria-expanded="mobileFiltersOpen"
              @click="mobileFiltersOpen = !mobileFiltersOpen"
            >
              <Icon name="filter" size="sm" aria-hidden="true" />
              <span>{{ t('common.filter', '筛选') }}</span>
              <span v-if="activeSecondaryFilterCount > 0" class="keys-filter-badge">{{ activeSecondaryFilterCount }}</span>
            </button>
          </div>
          <div class="keys-secondary-filters flex flex-col gap-3" :data-open="mobileFiltersOpen || undefined">
          <div class="flex flex-wrap items-center gap-3">
            <label data-field-role="filter" class="block min-w-0 w-40">
              <span class="sr-only">{{ t('keys.group') }}</span>
              <Select
              :model-value="filterGroupId"
              :aria-label="t('keys.group')"
              class="w-40"
              :options="groupFilterOptions"
              :loading="groupPricingLoading"
              @update:model-value="onGroupFilterChange"
            />
            </label>
            <label data-field-role="filter" class="block min-w-0 w-40">
              <span class="sr-only">{{ t('common.status') }}</span>
              <Select
              :model-value="filterStatus"
              :aria-label="t('common.status')"
              class="w-40"
              :options="statusFilterOptions"
              @update:model-value="onStatusFilterChange"
            />
            </label>
            <div ref="sortToolbarTarget" class="inline-table-tools" />
            <div class="keys-table-tools">
              <button
                @click="refreshPage"
                :disabled="loading || groupPricingLoading"
                class="btn btn-secondary"
                :title="t('common.refresh')"
                :aria-label="t('common.refresh')"
              >
                <Icon name="refresh" size="md" :class="loading || groupPricingLoading ? 'animate-spin' : ''" />
              </button>
              <ColumnSettings
                :columns="orderedColumns"
                :hidden-columns="hiddenColumns"
                :required-columns="['id', 'name', 'actions']"
                @toggle="toggleColumn"
                @reorder="setColumnOrder"
                @reset="resetColumns"
              />
            </div>
            <div class="relative flex flex-wrap items-center gap-2" data-test="key-usage-date-range">
              <span class="text-sm text-gray-600 dark:text-gray-300">{{ t('keys.usageDateRange') }}</span>
              <DateRangePicker
                class="key-usage-range-picker"
                :start-date="usageStartDate"
                :end-date="usageEndDate"
                :preset="usagePreset"
                :show-last24-hours="false"
                @change="onUsageDateRangeChange"
              />
              <NewFeatureBadge
                v-if="authStore.isAdmin"
                :notice-id="NEW_FEATURE_NOTICES.apiKeyUsageDateRange"
                :user-id="authStore.user?.id"
              />
            </div>
          </div>
          <EndpointPopover
            class="keys-endpoints"
            v-if="publicSettings?.api_base_url || (publicSettings?.custom_endpoints?.length ?? 0) > 0"
            :api-base-url="publicSettings?.api_base_url || ''"
            :custom-endpoints="publicSettings?.custom_endpoints || []"
          />
          </div>
          <div v-if="failedUsage.size" class="flex flex-wrap items-center gap-2 text-sm" role="status">
            <span>{{ t('usage.statsUnavailable') }}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-test="retry-key-usage" @click="retryUsage">
              <Icon name="refresh" size="sm" aria-hidden="true" />{{ t('common.retry') }}
            </button>
          </div>
          <div v-if="selectedIds.length" class="flex flex-wrap items-center gap-3 text-sm">
            <span class="text-gray-600 dark:text-gray-300">
              {{ t('keys.bulkEdit.selectedCount', { count: selectedIds.length }) }}
            </span>
            <button
              class="btn btn-primary btn-sm"
              :disabled="loading || filterSearch !== appliedSearch"
              data-test="bulk-edit-keys"
              @click="showBulkEditModal = true"
            >
              {{ t('keys.bulkEdit.title') }}
            </button>
            <button class="btn btn-secondary btn-sm" @click="selectedIds = []">
              {{ t('keys.bulkEdit.clearSelection') }}
            </button>
          </div>
        </div>
      </template>

      <template #table>
        <KeyWorkspaceTable
          :toolbar-target="sortToolbarTarget"
          :columns="columns"
          @column-reorder="setColumnOrder"
          :data="apiKeys"
          :loading="loading"
          :busy-keys="busyKeyIds"
          :rename="renameKey"
          :sort-key="sortState.sort_by"
          :sort-order="sortState.sort_order"
          :selected-keys="selectedIds"
          @update:selected-keys="handleSelectionChange"
          @sort="handleSort"
        >
          <template #cell-id="{ value }">
            <span>{{ value }}</span>
          </template>

          <template #cell-key="{ row }">
            <span v-if="row.pelican_self_test" class="text-xs font-medium">{{ t('pelicanTests.self.managedKey') }}</span>
            <span v-else-if="!row.key">{{ t('apps.managed') }}</span>
            <button v-else class="keys-key-copy" :class="{ 'is-copied': copiedKeyId === row.id }" :title="copiedKeyId === row.id ? t('common.copied') : t('keys.copyToClipboard')" :disabled="busyKeyIds.has(row.id)" :aria-label="`${t('keys.copyToClipboard')}: ${row.name}`" @click.stop="copyToClipboard(row.key, row.id)">
              <span aria-live="polite">{{ copiedKeyId === row.id ? t('common.copied') : maskApiKey(row.key) }}</span><Icon :name="copiedKeyId === row.id ? 'check' : 'copy'" size="xs" />
            </button>
          </template>

          <template #cell-name="{ row }">{{ row.name }}</template>
          <template #name-indicator="{ row }">
              <Icon
                v-if="row.ip_whitelist?.length > 0 || row.ip_blacklist?.length > 0"
                name="shield"
                size="sm"
                class="theme-info-icon"
                :title="t('keys.ipRestrictionEnabled')"
              />
          </template>

          <template #cell-group="{ row }">
            <div class="group/dropdown">
              <button :ref="el => setGroupButtonRef(row.id, el)" class="keys-group-button" :disabled="!row.key || busyKeyIds.has(row.id)" :title="row.key ? `${row.group?.name || t('keys.noGroup')} · ${t('keys.clickToChangeGroup')}` : undefined" @click.stop="multiGroupEnabled && (row.group_ids?.length ?? 0) > 1 ? editKey(row) : openGroupSelector(row)">
                <span>{{ row.group?.name || t('keys.noGroup') }}</span><span v-if="multiGroupEnabled && (row.group_ids?.length ?? 0) > 1">+{{ (row.group_ids?.length ?? 0) - 1 }}</span><Icon v-if="row.key" name="chevronDown" size="xs" />
              </button>
            </div>
          </template>

          <template #cell-current_concurrency="{ row }">
            <div class="keys-concurrency-main" data-testid="key-concurrency">
              <span :class="concurrencyRows[row.id]?.concurrencyFull ? 'text-red-600 dark:text-red-400' : (concurrencyRows[row.id]?.current ?? 0) > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-400 dark:text-dark-500'" :title="t('keys.concurrencyCount')">
                <span class="sr-only">{{ t('keys.concurrencyCount') }}{{ ' ' }}</span>{{ concurrencyRows[row.id]?.current ?? '—' }}<template v-if="concurrencyRows[row.id]?.limit > 0"> / {{ concurrencyRows[row.id].limit }}</template>
              </span>
              <span v-if="(concurrencyRows[row.id]?.limit > 0 && (queuePolicy?.max_waiting ?? 0) > 0) || (concurrencyRows[row.id]?.waiting ?? 0) > 0" class="keys-waiting" :title="t('keys.waitingCount')" :class="concurrencyRows[row.id]?.full ? 'text-red-600 dark:text-red-400' : (concurrencyRows[row.id]?.waiting ?? 0) > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-400 dark:text-dark-500'">
                <Icon name="clock" size="xs" /><span class="sr-only">{{ t('keys.waitingCount') }}{{ ' ' }}</span>{{ concurrencyRows[row.id]?.waiting ?? '—' }}<template v-if="concurrencyRows[row.id]?.limit > 0 && (queuePolicy?.max_waiting ?? 0) > 0"> / {{ queuePolicy!.max_waiting }}</template><span v-if="concurrencyRows[row.id]?.full"> · {{ t('keys.queueFull') }}</span>
              </span>
              <span v-if="concurrencyRows[row.id]?.limit > 0 && queuePolicy?.max_waiting === 0" class="sr-only">{{ t('keys.queueOff') }}</span>
              <span v-if="concurrencyRows[row.id]?.notice" class="keys-concurrency-notice">{{ concurrencyRows[row.id].notice }}</span>
              <span v-if="concurrencyRows[row.id]?.limit > 0 && !queuePolicy" class="keys-concurrency-notice">{{ t(concurrencyState.status === 'loading' ? 'keys.queuePolicyLoading' : 'keys.queuePolicyUnavailable') }}</span>
            </div>
          </template>

          <template #cell-usage="{ row }">
            <div class="key-usage-cell">
              <span v-if="pendingUsage.has(row.id)" data-test="usage-pending" class="inline-block h-3 w-14 animate-pulse rounded bg-gray-200 dark:bg-dark-600" />
              <span v-else :title="Number.isFinite(usageStats[row.id]?.total_actual_cost) ? `${t('keys.selectedPeriod')}: ${formatUsageCost(row.id, 'total_actual_cost')}` : t('usage.statsUnavailable')">
                {{ t('keys.today') }} <span class="keys-quota-used" data-testid="key-today-usage">{{ formatUsageCost(row.id, 'today_actual_cost', 2) }}</span>
              </span>
              <div v-if="row.rate_limit_1d > 0" class="mt-1 text-xs tabular-nums">
                <div class="flex flex-wrap items-center gap-1">
                  <span>{{ t('keys.dailyQuota') }}</span>
                  <NewFeatureBadge v-if="authStore.isAdmin" compact :notice-id="NEW_FEATURE_NOTICES.apiKeyDailyQuota" :user-id="authStore.user?.id" />
                  <span class="key-quota-values flex flex-wrap gap-x-1" :class="quotaColor(row.usage_1d, row.rate_limit_1d)">
                    <span class="key-usage-amount break-all">${{ (row.usage_1d ?? 0).toFixed(2) }}</span>
                    <span>/</span>
                    <span class="key-usage-amount break-all">${{ row.rate_limit_1d.toFixed(2) }}</span>
                  </span>
                </div>
                <progress class="block h-1 w-full" :aria-label="t('keys.dailyQuota')" :max="row.rate_limit_1d" :value="row.usage_1d ?? 0" />
                <span class="text-gray-500 dark:text-gray-400">{{ t('keys.dailyResetIn', { time: dailyCountdown }) }}</span>
              </div>
            </div>
          </template>

          <template #cell-rate_limit="{ row }">
            <div v-if="row.rate_limit_5h > 0 || row.rate_limit_7d > 0" class="space-y-1.5 min-w-[140px]">
              <!-- 5h window -->
              <div v-if="row.rate_limit_5h > 0">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-gray-500 dark:text-gray-400">5h</span>
                  <span :class="[
                    'font-medium tabular-nums',
                    row.usage_5h >= row.rate_limit_5h ? 'text-red-500' :
                    row.usage_5h >= row.rate_limit_5h * 0.8 ? 'text-yellow-500' :
                    'text-gray-700 dark:text-gray-300'
                  ]">
                    ${{ row.usage_5h?.toFixed(2) || '0.00' }}/${{ row.rate_limit_5h?.toFixed(2) }}
                  </span>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-all',
                      row.usage_5h >= row.rate_limit_5h ? 'bg-red-500' :
                      row.usage_5h >= row.rate_limit_5h * 0.8 ? 'bg-yellow-500' :
                      'bg-emerald-500'
                    ]"
                    :style="{ width: Math.min((row.usage_5h / row.rate_limit_5h) * 100, 100) + '%' }"
                  />
                </div>
                <div v-if="row.reset_5h_at && formatResetTime(row.reset_5h_at)" class="text-2xs text-gray-400 dark:text-gray-500 tabular-nums">
                  ⟳ {{ formatResetTime(row.reset_5h_at) }}
                </div>
              </div>
              <!-- 7d window -->
              <div v-if="row.rate_limit_7d > 0">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-gray-500 dark:text-gray-400">7d</span>
                  <span :class="[
                    'font-medium tabular-nums',
                    row.usage_7d >= row.rate_limit_7d ? 'text-red-500' :
                    row.usage_7d >= row.rate_limit_7d * 0.8 ? 'text-yellow-500' :
                    'text-gray-700 dark:text-gray-300'
                  ]">
                    ${{ row.usage_7d?.toFixed(2) || '0.00' }}/${{ row.rate_limit_7d?.toFixed(2) }}
                  </span>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-all',
                      row.usage_7d >= row.rate_limit_7d ? 'bg-red-500' :
                      row.usage_7d >= row.rate_limit_7d * 0.8 ? 'bg-yellow-500' :
                      'bg-emerald-500'
                    ]"
                    :style="{ width: Math.min((row.usage_7d / row.rate_limit_7d) * 100, 100) + '%' }"
                  />
                </div>
                <div v-if="row.reset_7d_at && formatResetTime(row.reset_7d_at)" class="text-2xs text-gray-400 dark:text-gray-500 tabular-nums">
                  ⟳ {{ formatResetTime(row.reset_7d_at) }}
                </div>
              </div>

            </div>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">-</span>
          </template>

          <template #cell-expires_at="{ row }">
            <span v-if="row.expires_at" :class="[
              'text-sm',
              new Date(row.expires_at) < new Date() ? 'text-red-500 dark:text-red-400' : 'text-gray-500 dark:text-dark-400'
            ]">
              {{ formatDateTime(row.expires_at) }}
            </span>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">{{ t('keys.noExpiration') }}</span>
          </template>

          <template #cell-status="{ row }">
            <span v-if="dailyExhausted(row)" class="badge badge-warning" :title="t('keys.dailyQuotaHint')">{{ t('keys.dailyExhausted') }}</span>
            <span v-if="!row.key && !dailyExhausted(row)">{{ t('keys.status.' + row.status) }}</span>
            <button
              v-else-if="row.key && (row.status === 'active' || row.status === 'inactive')"
              type="button"
              role="switch"
              class="keys-status-switch"
              :aria-checked="row.status === 'active'"
              :aria-label="`${t('common.status')}: ${row.name}`"
              :title="t('keys.status.' + row.status)"
              :disabled="busyKeyIds.has(row.id) || loading"
              @click.stop="toggleKeyStatus(row)"
            >
              <span class="keys-switch-track" aria-hidden="true"><span /></span>
            </button>
            <button v-else-if="row.key" class="keys-blocked-status" :class="row.status === 'expired' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'" :disabled="busyKeyIds.has(row.id)" :title="t('common.edit')" @click.stop="editKey(row)">{{ t('keys.status.' + row.status) }}</button>
          </template>

          <template #cell-last_used_at="{ row }">
            <span v-if="row.last_used_at" class="text-sm text-gray-500 dark:text-dark-400">
              {{ formatDateTime(row.last_used_at) }}
            </span>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">-</span>
          </template>

          <template #cell-last_used_ip="{ value }">
            <span v-if="value" class="text-sm text-gray-500 dark:text-dark-400">
              {{ value }}
            </span>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">-</span>
          </template>

          <template #cell-created_at="{ row }">
            <span class="text-sm text-gray-500 dark:text-dark-400">{{ formatDateTime(row.created_at) }}</span>
          </template>

          <template #cell-actions="{ row }">
            <button v-if="row.pelican_self_test" type="button" class="btn btn-danger btn-sm" :disabled="handleDeleteAction.busy.value" @click.stop="confirmDelete(row)">
              <Icon name="trash" size="sm" />{{ t('common.delete') }}
            </button>
            <router-link v-else-if="!row.key" to="/settings/app-grants" class="text-primary-600">{{ t('apps.grants') }}</router-link>
            <div v-else class="keys-row-actions">
              <button class="keys-use-button" data-testid="connect-key-row" :disabled="row.status !== 'active' || busyKeyIds.has(row.id)" :title="kw.use" :aria-label="kw.use" @click.stop="openConnection(row)"><Icon name="link" size="sm" /><span>{{ kw.use }}</span></button>
              <button :disabled="busyKeyIds.has(row.id)" :title="t('common.edit')" :aria-label="t('common.edit')" @click.stop="editKey(row)"><Icon name="edit" size="sm" /><span class="sr-only">{{ t('common.edit') }}</span></button>
              <button :title="kc.requests" :aria-label="kc.requests" @click.stop="viewKeyRequests(row)"><Icon name="document" size="sm" /><span class="sr-only">{{ kc.requests }}</span></button>
              <button v-if="(row.rate_limit_5h > 0 || row.rate_limit_7d > 0) && (row.usage_5h > 0 || row.usage_7d > 0)" data-testid="reset-key-rate-limit" :data-key-id="row.id" :disabled="busyKeyIds.has(row.id) || resetRateLimitUsageAction.busy.value || loading" :title="t('keys.resetRateLimitUsage')" :aria-label="t('keys.resetRateLimitUsage')" @click.stop="confirmResetRateLimitFromTable(row)"><Icon name="refresh" size="sm" /><span class="sr-only">{{ t('keys.resetRateLimitUsage') }}</span></button>
              <button :disabled="busyKeyIds.has(row.id)" :title="t('common.delete')" :aria-label="t('common.delete')" @click.stop="confirmDelete(row)"><Icon name="trash" size="sm" /><span class="sr-only">{{ t('common.delete') }}</span></button>
            </div>
          </template>

          <template #details-extra="{ row }">
            <div class="keys-extra-details">
              <section>
                <AppHeading variant="subsection" as="h3">{{ t('keys.group') }}</AppHeading>
                <GroupBadge v-if="row.group" v-bind="keyGroupBadge(row.group)" />
                <div v-if="(row.group_ids?.length ?? 0) > 1" class="keys-extra-groups">{{ (row.group_ids ?? []).map((id: number) => groups.find(group => group.id === id)?.name || '#' + id).join(' · ') }}</div>
              </section>
              <section><AppHeading variant="subsection" as="h3">{{ t('keys.usage') }}</AppHeading>
                <dl class="keys-usage-details">
                  <div>
                    <dt>{{ usagePreset === '30days' ? t('keys.total') : t('keys.selectedPeriod') }}</dt>
                    <dd data-testid="key-total-usage" :aria-busy="pendingUsage.has(row.id) || undefined">
                      <span v-if="pendingUsage.has(row.id)" class="inline-block h-3 w-14 animate-pulse rounded bg-gray-200 dark:bg-dark-600"><span class="sr-only">{{ t('common.loading') }}</span></span>
                      <template v-else>{{ formatUsageCost(row.id, 'total_actual_cost') }}</template>
                    </dd>
                  </div>
                  <div><dt>{{ t('keys.quota') }}</dt><dd class="key-quota-values flex flex-wrap gap-x-1" :class="quotaColor(row.quota_used, row.quota)"><span class="key-usage-amount break-all">${{ (row.quota_used ?? 0).toFixed(4) }}</span><span>/</span><span class="key-usage-amount break-all">{{ row.quota > 0 ? '$' + row.quota.toFixed(2) : kw.unlimited }}</span></dd></div>
                </dl>
              </section>
            </div>

          </template>

          <template #empty>
            <EmptyState v-if="listError"
              :title="workbenchCopy.error" :action-text="workbenchCopy.retry" @action="retryKeys"
            />
            <EmptyState v-else-if="hasWorkbenchFilters"
              :title="workbenchCopy.noMatch" :description="workbenchCopy.noMatchHint" :action-text="workbenchCopy.clear" @action="clearWorkbenchFilters"
            />
            <EmptyState v-else
              :title="t('keys.noKeysYet')"
              :description="t('keys.createFirstKey')"
              :action-text="t('keys.createKey')"
              @action="showCreateModal = true"
            />
          </template>
        </KeyWorkspaceTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel
          v-if="!(listError && !apiKeys.length)"
          :loading="loading || loadingMore || refreshing"
          :error="listError"
          :has-more="hasMoreKeys"
          @load-more="loadMoreKeys"
          @retry="retryKeys"
        />
      </template>
    </TablePageLayout>

    <!-- Create/Edit Modal -->
    <BaseDialog
      :show="keyFormVisible"
      :title="showEditModal ? t('keys.editKey') : t('keys.createKey')"
      width="normal"
      @close="closeModals"
    >
      <form id="key-form" @submit.prevent="handleSubmit" class="space-y-5">
        <div>
          <label :id="'field-' + fieldLabelScope + '-1'" class="input-label">{{ t('keys.nameLabel') }}</label>
          <input :aria-labelledby="'field-' + fieldLabelScope + '-1'"
            v-model="formData.name"
            type="text"
            required
            class="input"
            :placeholder="t('keys.namePlaceholder')"
            data-testid="key-form-name"
          />
        </div>

        <fieldset v-if="!showEditModal" data-testid="key-form-provider">
          <legend class="input-label">{{ t('keys.providerLabel') }}</legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label
              v-for="provider in createProviderOptions"
              :key="provider.value"
              class="relative min-w-0"
              :class="provider.count === 0 ? 'cursor-not-allowed' : 'cursor-pointer'"
            >
              <input
                type="radio"
                name="key-provider"
                :value="provider.value"
                :checked="createProvider === provider.value"
                :disabled="provider.count === 0"
                class="peer sr-only"
                @change="selectCreateProvider(provider.value)"
              />
              <span
                class="flex h-full flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white px-2 py-3 text-center transition-colors peer-checked:border-primary-500 peer-checked:bg-primary-50/60 peer-checked:ring-1 peer-checked:ring-primary-500 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-500 peer-disabled:opacity-40 dark:border-dark-600 dark:bg-dark-800 dark:peer-checked:border-primary-500 dark:peer-checked:bg-primary-500/10"
                :class="provider.count > 0 && 'hover:border-primary-300 dark:hover:border-primary-700'"
              >
                <span class="flex h-8 items-center justify-center gap-1.5" aria-hidden="true">
                  <span
                    v-for="platform in KEY_GROUP_PROVIDER_ICONS[provider.value]"
                    :key="platform"
                    class="flex h-8 w-8 items-center justify-center rounded-lg"
                    :class="platformBadgeLightClass(platform)"
                  >
                    <PlatformIcon :platform="platform" size="lg" />
                  </span>
                </span>
                <span class="text-sm font-semibold text-gray-800 dark:text-gray-100">{{ provider.label }}</span>
              </span>
              <span
                v-if="createProvider === provider.value"
                class="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary-500 text-white"
                aria-hidden="true"
              >
                <Icon name="check" size="xs" :stroke-width="3" />
              </span>
            </label>
          </div>
          <p v-if="groupPricing || groupPricingLoading" class="mt-2 text-xs leading-5 text-gray-500 dark:text-gray-400" aria-live="polite">
            {{ groups.length ? t(`keys.providerHints.${createProvider}`) : t(groupPricingLoading ? 'common.loading' : 'common.noGroupsAvailable') }}
          </p>
        </fieldset>

        <div>
          <label :id="'field-' + fieldLabelScope + '-2'" class="input-label" for="key-form-group">{{ t('keys.groupLabel') }}</label>
          <Select
            :key="showEditModal ? 'edit' : createProvider"
            id="key-form-group"
            match-trigger-width
            :aria-label="t('keys.groupLabel')"
            v-model="formData.group_id"
            :options="formGroupOptions"
            :loading="groupPricingLoading"
            :placeholder="t('keys.selectGroup')"
            :empty-text="groupPricing ? t('common.noGroupsAvailable') : workbenchCopy.pricingError"
            :searchable="true"
            :search-placeholder="t('keys.searchGroup')"
            data-testid="key-form-group"
          >
            <template #selected="{ option }">
              <GroupBadge v-if="option" v-bind="(option as GroupOption).badge" />
              <span v-else-if="showEditModal && selectedKey?.group && selectedKey.group_id === formData.group_id">{{ selectedKey.group.name }}</span>
              <span v-else class="text-gray-400">{{ t(groupPricingLoading ? 'common.loading' : 'keys.selectGroup') }}</span>
            </template>
            <template #option="{ option, selected }">
              <GroupOptionItem
                v-bind="(option as GroupOption).badge"
                :description="(option as GroupOption).description"
                :selected="selected"
              />
            </template>
          </Select>
          <div v-if="!groupPricing && !groupPricingLoading" role="alert" class="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {{ workbenchCopy.pricingError }}
            <button type="button" class="btn btn-secondary btn-sm" data-test="retry-group-pricing" @click="loadGroupPricing">
              <Icon name="refresh" size="sm" aria-hidden="true" />{{ t('common.retry') }}
            </button>
          </div>
          <KeyAdditionalGroups
            v-if="!publicSettingsLoading && multiGroupEnabled && groupPricing"
            v-model="formData.group_ids"
            :groups="groups"
            :primary-group-id="formData.group_id"
            :user-rates="userGroupRates"
          />
          <p v-if="!multiGroupEnabled" class="input-hint" data-testid="key-single-group-hint">{{ t('keys.singleGroupHint') }}</p>
        </div>

        <div v-if="canForceOpenAIFast" class="flex items-center justify-between gap-4">
          <div class="min-w-0">
            <label :for="`key-force-fast-${fieldLabelScope}`" class="input-label mb-0">{{ t('keys.forceOpenAIFast') }}</label>
            <p :id="`key-force-fast-hint-${fieldLabelScope}`" class="input-hint">{{ t('keys.forceOpenAIFastHint') }}</p>
          </div>
          <Toggle
            :id="`key-force-fast-${fieldLabelScope}`"
            v-model="formData.force_openai_fast"
            :aria-describedby="`key-force-fast-hint-${fieldLabelScope}`"
            :disabled="submitting"
            data-testid="key-force-openai-fast"
          />
        </div>

        <details :open="showEditModal" class="border-t border-gray-200 pt-4 dark:border-dark-700" data-testid="key-advanced-settings">
          <summary class="cursor-pointer font-medium">{{ kc.advanced }}</summary>
          <div class="mt-4 space-y-5">
        <!-- Custom Key Section (only for create) -->
        <div v-if="!showEditModal" class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.customKeyLabel') }}</label>
            <Toggle :model-value="formData.use_custom_key" :aria-label="t('keys.customKeyLabel')" @click="formData.use_custom_key = !formData.use_custom_key" size="small" />
          </div>
          <div v-if="formData.use_custom_key">
            <label class="block min-w-0">
              <span class="mb-1 block text-2xs text-gray-600 dark:text-gray-300">{{ t('keys.customKeyPlaceholder') }}</span>
              <input
              v-model="formData.custom_key"
              type="text"
              class="input font-mono"
              :placeholder="t('keys.customKeyPlaceholder')"
              :class="{ 'border-red-500 dark:border-red-500': customKeyError }"
            />
            </label>
            <p v-if="customKeyError" class="mt-1 text-sm text-red-500">{{ customKeyError }}</p>
            <p v-else class="input-hint">{{ t('keys.customKeyHint') }}</p>
          </div>
        </div>

        <div v-if="showEditModal">
          <label :id="'field-' + fieldLabelScope + '-3'" class="input-label">{{ t('keys.statusLabel') }}</label>
          <Select :aria-labelledby="'field-' + fieldLabelScope + '-3'" :aria-label="t('keys.statusLabel')"
            v-model="formData.status"
            :options="statusOptions"
            :placeholder="t('keys.selectStatus')"
          />
        </div>

        <div v-if="showEditModal && authStore.isAdmin" class="rounded-xl border border-gray-200 p-4 dark:border-dark-600">
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn btn-secondary" data-test="edit-key-model-policy" @click="showModelPolicy = true">
              {{ t('apiKeyModelPolicy.title') }}
            </button>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyModelPolicy" :user-id="authStore.user?.id" />
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyLongContext" :user-id="authStore.user?.id" compact />
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyContextTokenLimit" :user-id="authStore.user?.id" compact />
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyAccountAllowlist" :user-id="authStore.user?.id" compact />
          </div>
          <p class="mt-2 text-sm text-gray-500 dark:text-dark-300">{{ t('apiKeyModelPolicy.scopeHint') }}</p>
        </div>

        <!-- IP Restriction Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.ipRestriction') }}</label>
            <Toggle :model-value="formData.enable_ip_restriction" :aria-label="t('keys.ipRestriction')" @click="formData.enable_ip_restriction = !formData.enable_ip_restriction" size="small" />
          </div>

          <div v-if="formData.enable_ip_restriction" class="space-y-4 pt-2">
            <div>
              <label :id="'field-' + fieldLabelScope + '-4'" class="input-label">{{ t('keys.ipWhitelist') }}</label>
              <textarea :aria-labelledby="'field-' + fieldLabelScope + '-4'"
                v-model="formData.ip_whitelist"
                rows="3"
                class="input font-mono text-sm"
                :placeholder="t('keys.ipWhitelistPlaceholder')"
              />
              <p class="input-hint">{{ t('keys.ipWhitelistHint') }}</p>
            </div>

            <div>
              <label :id="'field-' + fieldLabelScope + '-5'" class="input-label">{{ t('keys.ipBlacklist') }}</label>
              <textarea :aria-labelledby="'field-' + fieldLabelScope + '-5'"
                v-model="formData.ip_blacklist"
                rows="3"
                class="input font-mono text-sm"
                :placeholder="t('keys.ipBlacklistPlaceholder')"
              />
              <p class="input-hint">{{ t('keys.ipBlacklistHint') }}</p>
            </div>
          </div>
        </div>

        <div>
          <label for="key-concurrency-limit" class="input-label">{{ t('keys.concurrencyLimit') }}</label>
          <input
            id="key-concurrency-limit"
            v-model.number="formData.concurrency_limit"
            type="number"
            min="0"
            step="1"
            placeholder="0"
            class="input"
            :class="{ 'border-red-500 dark:border-red-500': concurrencyLimitError }"
            :aria-invalid="!!concurrencyLimitError"
            :aria-describedby="concurrencyLimitError ? 'key-concurrency-hint key-queue-policy key-concurrency-error' : 'key-concurrency-hint key-queue-policy'"
          />
          <p id="key-concurrency-hint" class="input-hint">{{ t('keys.concurrencyLimitHint') }}</p>
          <p id="key-queue-policy" class="input-hint">
            {{ queuePolicyDescription }}
            <span v-if="queuePolicy && concurrencyState.status === 'stale' && queueApplicable"> {{ t('keys.concurrencyStale') }}</span>
          </p>
          <p v-if="queuePolicy && queuePolicy.max_waiting > 0 && queueApplicable" class="input-hint">{{ t('keys.queueHint') }}</p>
          <p v-if="concurrencyLimitError" id="key-concurrency-error" class="mt-1 text-sm text-red-500" role="alert">
            {{ concurrencyLimitError }}
          </p>
        </div>

        <!-- Quota Limit Section -->
        <div class="space-y-3">
          <label :id="'field-' + fieldLabelScope + '-6'" class="input-label">{{ t('keys.quotaLimit') }}</label>
          <!-- Switch commented out - always show input, 0 = unlimited
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.quotaLimit') }}</label>
            <button
              type="button"
              role="switch"
              :aria-checked="formData.enable_quota"
              :aria-label="t('keys.quota')"
              @click="formData.enable_quota = !formData.enable_quota"
              :class="[
                'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                formData.enable_quota ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dark-600'
              ]"
            >
              <span
                :class="[
                  'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                  formData.enable_quota ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>
          -->

          <div class="space-y-4">
            <div>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-6'"
                  v-model.number="formData.quota"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="t('keys.quotaAmountPlaceholder')"
                />
              </div>
              <p class="input-hint">{{ t('keys.quotaAmountHint') }}</p>
            </div>

            <!-- Quota used display (only in edit mode) -->
            <div v-if="showEditModal && selectedKey && selectedKey.quota > 0">
              <label class="input-label">{{ t('keys.quotaUsed') }}</label>
              <div class="flex items-center gap-2">
                <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700">
                  <span class="font-medium text-gray-900 dark:text-white">
                    ${{ selectedKey.quota_used?.toFixed(4) || '0.0000' }}
                  </span>
                  <span class="mx-2 text-gray-400">/</span>
                  <span class="text-gray-500 dark:text-gray-400">
                    ${{ selectedKey.quota?.toFixed(2) || '0.00' }}
                  </span>
                </div>
                <button
                  type="button"
                  @click="confirmResetQuota"
                  class="btn btn-secondary text-sm"
                  :title="t('keys.resetQuotaUsed')"
                >
                  {{ t('keys.resetQuotaUsed') }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Daily Limit -->
        <div class="space-y-3">
          <div class="flex items-center gap-2" data-test="daily-quota-field">
            <label for="key-daily-quota" class="input-label">{{ t('keys.rateLimit1d') }}</label>
            <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.apiKeyDailyQuota" :user-id="authStore.user?.id" />
          </div>
          <div class="relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
            <input
              id="key-daily-quota"
              v-model.number="formData.rate_limit_1d"
              type="number"
              step="any"
              min="0"
              class="input pl-7"
              placeholder="0"
            />
          </div>
          <p class="input-hint">{{ t('keys.dailyQuotaHint') }}</p>
          <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_1d > 0" class="mt-2">
            <label class="input-label">{{ t('keys.dailyUsed') }}</label>
            <div class="flex flex-wrap items-center gap-2">
              <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                <span :class="[
                  'font-medium',
                  selectedKey.usage_1d >= selectedKey.rate_limit_1d ? 'text-red-500' :
                  selectedKey.usage_1d >= selectedKey.rate_limit_1d * 0.8 ? 'text-yellow-500' :
                  'text-gray-900 dark:text-white'
                ]">
                  ${{ selectedKey.usage_1d?.toFixed(4) || '0.0000' }}
                </span>
                <span class="mx-2 text-gray-400">/</span>
                <span class="text-gray-500 dark:text-gray-400">
                  ${{ selectedKey.rate_limit_1d?.toFixed(2) || '0.00' }}
                </span>
              </div>
              <button type="button" class="btn btn-secondary text-sm" data-test="reset-daily"
                @click="showResetDailyDialog = true">{{ t('keys.resetDaily') }}</button>
            </div>
            <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
              <div
                :class="[
                  'h-full rounded-full transition-all',
                  selectedKey.usage_1d >= selectedKey.rate_limit_1d ? 'bg-red-500' :
                  selectedKey.usage_1d >= selectedKey.rate_limit_1d * 0.8 ? 'bg-yellow-500' :
                  'bg-green-500'
                ]"
                :style="{ width: Math.min((selectedKey.usage_1d / selectedKey.rate_limit_1d) * 100, 100) + '%' }"
              />
            </div>
          </div>
        </div>

        <!-- Rate Limit Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.rateLimitSection') }}</label>
            <Toggle v-model="formData.enable_rate_limit" data-test="toggle-rate-limit" :aria-label="t('keys.rateLimitColumn')" size="small" />
          </div>

          <div v-if="formData.enable_rate_limit" class="space-y-4 pt-2">
            <p class="input-hint -mt-2">{{ t('keys.rateLimitHint') }}</p>
            <!-- 5-Hour Limit -->
            <div>
              <label :id="'field-' + fieldLabelScope + '-7'" class="input-label">{{ t('keys.rateLimit5h') }}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-7'"
                  v-model.number="formData.rate_limit_5h"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="'0'"
                />
              </div>
              <!-- Usage info (edit mode only) -->
              <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_5h > 0" class="mt-2">
                <div class="flex items-center gap-2">
                  <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                    <span :class="[
                      'font-medium',
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h ? 'text-red-500' :
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h * 0.8 ? 'text-yellow-500' :
                      'text-gray-900 dark:text-white'
                    ]">
                      ${{ selectedKey.usage_5h?.toFixed(4) || '0.0000' }}
                    </span>
                    <span class="mx-2 text-gray-400">/</span>
                    <span class="text-gray-500 dark:text-gray-400">
                      ${{ selectedKey.rate_limit_5h?.toFixed(2) || '0.00' }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-all',
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h ? 'bg-red-500' :
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h * 0.8 ? 'bg-yellow-500' :
                      'bg-green-500'
                    ]"
                    :style="{ width: Math.min((selectedKey.usage_5h / selectedKey.rate_limit_5h) * 100, 100) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- 7-Day Limit -->
            <div>
              <label :id="'field-' + fieldLabelScope + '-9'" class="input-label">{{ t('keys.rateLimit7d') }}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-9'"
                  v-model.number="formData.rate_limit_7d"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="'0'"
                />
              </div>
              <!-- Usage info (edit mode only) -->
              <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_7d > 0" class="mt-2">
                <div class="flex items-center gap-2">
                  <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                    <span :class="[
                      'font-medium',
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d ? 'text-red-500' :
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d * 0.8 ? 'text-yellow-500' :
                      'text-gray-900 dark:text-white'
                    ]">
                      ${{ selectedKey.usage_7d?.toFixed(4) || '0.0000' }}
                    </span>
                    <span class="mx-2 text-gray-400">/</span>
                    <span class="text-gray-500 dark:text-gray-400">
                      ${{ selectedKey.rate_limit_7d?.toFixed(2) || '0.00' }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-all',
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d ? 'bg-red-500' :
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d * 0.8 ? 'bg-yellow-500' :
                      'bg-green-500'
                    ]"
                    :style="{ width: Math.min((selectedKey.usage_7d / selectedKey.rate_limit_7d) * 100, 100) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- Reset Rate Limit button (edit mode only) -->
            <div v-if="showEditModal && selectedKey && (selectedKey.rate_limit_5h > 0 || selectedKey.rate_limit_7d > 0)">
              <button
                type="button"
                @click="confirmResetRateLimit"
                class="btn btn-secondary text-sm"
              >
                {{ t('keys.resetRateLimitUsage') }}
              </button>
            </div>
          </div>
        </div>

        <!-- Expiration Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.expiration') }}</label>
            <Toggle :model-value="formData.enable_expiration" :aria-label="t('keys.expiresAt')" @click="formData.enable_expiration = !formData.enable_expiration" size="small" />
          </div>

          <div v-if="formData.enable_expiration" class="space-y-4 pt-2">
            <!-- Quick select buttons (for both create and edit mode) -->
            <div class="flex flex-wrap gap-2">
              <button
                v-for="days in ['7', '30', '90']"
                :key="days"
                type="button"
                @click="setExpirationDays(parseInt(days))"
                :class="[
                  'rounded-lg px-3 py-1.5 text-sm transition-colors',
                  formData.expiration_preset === days
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-400 dark:hover:bg-dark-600'
                ]"
              >
                {{ showEditModal ? t('keys.extendDays', { days }) : t('keys.expiresInDays', { days }) }}
              </button>
              <button
                type="button"
                @click="formData.expiration_preset = 'custom'"
                :class="[
                  'rounded-lg px-3 py-1.5 text-sm transition-colors',
                  formData.expiration_preset === 'custom'
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-400 dark:hover:bg-dark-600'
                ]"
              >
                {{ t('keys.customDate') }}
              </button>
            </div>

            <!-- Date picker (always show for precise adjustment) -->
            <div>
              <label :id="'field-' + fieldLabelScope + '-10'" class="input-label">{{ t('keys.expirationDate') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-10'"
                v-model="formData.expiration_date"
                type="datetime-local"
                :required="!showEditModal"
                @input="formData.expiration_preset = 'custom'"
                class="input"
              />
              <p class="input-hint">{{ t('keys.expirationDateHint') }}</p>
            </div>

            <!-- Current expiration display (only in edit mode) -->
            <div v-if="showEditModal && selectedKey?.expires_at" class="text-sm">
              <span class="text-gray-500 dark:text-gray-400">{{ t('keys.currentExpiration') }}: </span>
              <span class="font-medium text-gray-900 dark:text-white">
                {{ formatDateTime(selectedKey.expires_at) }}
              </span>
            </div>
          </div>
        </div>
          </div>
        </details>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button @click="closeModals" type="button" class="btn btn-secondary">
            {{ t('common.cancel') }}
          </button>
          <button
            form="key-form"
            type="submit"
            :disabled="submitting"
            class="btn btn-primary"
            data-testid="key-form-submit"
          >
            <svg
              v-if="submitting"
              class="-ml-1 mr-2 h-4 w-4 animate-spin"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                class="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                stroke-width="4"
              ></circle>
              <path
                class="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
            {{
              submitting
                ? t('keys.saving')
                : showEditModal
                  ? t('common.update')
                  : t('common.create')
            }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <BulkEditKeysModal
      :show="showBulkEditModal"
      :selected-keys="selectedApiKeys"
      :groups="groups"
      @close="showBulkEditModal = false"
      @updated="handleBulkUpdated"
    >
      <template #daily-notice>
        <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.apiKeyDailyQuota" :user-id="authStore.user?.id" />
      </template>
    </BulkEditKeysModal>

    <ApiKeyModelPolicyDialog
      v-if="authStore.isAdmin"
      :show="showModelPolicy && showEditModal"
      :api-key="selectedKey"
      @close="showModelPolicy = false"
      @updated="applyUpdatedKey"
    />

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog :busy="handleDeleteAction.busy.value"
      :show="showDeleteDialog"
      :title="t('keys.deleteKey')"
      :message="t(selectedKey?.pelican_self_test ? 'pelicanTests.self.deleteKey' : 'keys.deleteConfirmMessage', { name: selectedKey?.name })"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="handleDelete"
      @cancel="showDeleteDialog = false"
    />

    <!-- Reset Quota Confirmation Dialog -->
    <ConfirmDialog :busy="resetQuotaUsedAction.busy.value"
      :show="showResetQuotaDialog"
      :title="t('keys.resetQuotaTitle')"
      :message="t('keys.resetQuotaConfirmMessage', { name: selectedKey?.name, used: selectedKey?.quota_used?.toFixed(4) })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetQuotaUsed"
      @cancel="showResetQuotaDialog = false"
    />

    <!-- Reset Daily Quota Confirmation Dialog -->
    <ConfirmDialog :busy="resetDailyQuotaAction.busy.value"
      :show="showResetDailyDialog"
      :title="t('keys.resetDaily')"
      :message="t('keys.resetDailyConfirm', { name: selectedKey?.name, used: selectedKey?.usage_1d?.toFixed(4) })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetDailyQuota"
      @cancel="showResetDailyDialog = false"
    />

    <!-- Reset Rate Limit Confirmation Dialog -->
    <ConfirmDialog :busy="resetRateLimitUsageAction.busy.value"
      :show="showResetRateLimitDialog"
      :title="t('keys.resetRateLimitTitle')"
      :message="t('keys.resetRateLimitConfirmMessage', { name: selectedKey?.name })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetRateLimitUsage"
      @cancel="showResetRateLimitDialog = false"
    />


    <BaseDialog :show="showConnectionDialog" :title="kc.connect" width="normal" @close="closeConnection">
      <div class="space-y-4">
        <label class="input-label" for="connection-key-search">{{ kc.chooseKey }}</label>
        <form class="workspace-filter-controls flex gap-2" @submit.prevent="loadConnectionKeys()">
          <input id="connection-key-search" v-model="connectionSearch" class="input" :placeholder="t('keys.searchPlaceholder')" />
          <button type="submit" class="btn btn-secondary">{{ kc.search }}</button>
        </form>
        <p v-if="connectionError" role="alert">{{ connectionError }}</p>
        <p v-if="connectionLoading" role="status">{{ t('common.loading') }}</p>
        <DocumentRows v-else as="ul" :items="connectionKeys" item-key="id" :estimate-height="48" class="divide-y divide-gray-200 dark:divide-dark-700">
          <template #default="{ item: key }">
            <span v-if="key.pelican_self_test" class="flex justify-between py-3">{{ key.name }} <span>{{ t('pelicanTests.self.managedKey') }}</span></span>
            <router-link v-else-if="!key.key" to="/settings/app-grants" class="flex justify-between py-3">{{ key.name }} <span>{{ t('apps.managed') }}</span></router-link>
            <button v-else class="flex w-full items-center justify-between gap-3 py-3 text-left" :data-testid="`choose-connection-key-${key.id}`" @click="openConnection(key)"><span>{{ key.name }}</span><code>{{ maskApiKey(key.key) }}</code></button>
          </template>
        </DocumentRows>
        <p v-if="!connectionLoading && !connectionError && !connectionKeys.length">{{ t('keys.noKeysYet') }}</p>
        <div class="flex flex-wrap justify-between gap-3">
          <InfiniteListSentinel :loading="connectionLoading" :error="connectionError" :has-more="connectionPickerActive && connectionHasMore" :progress="connectionKeys.length" @load-more="connectionList.loadMore" @retry="retryConnectionKeys" />
          <button class="btn btn-primary" @click="createFromConnection">{{ t('keys.createKey') }}</button>
        </div>
      </div>
    </BaseDialog>

    <!-- Use Key Modal -->
    <UseKeyModal
      :show="showUseKeyModal"
      :api-key="selectedKey?.key || ''"
      :key-record="selectedKey"
      :public-settings="publicSettings"
      :base-url="publicSettings?.api_base_url || ''"
      :site-name="publicSettings?.site_name"
      :platform="selectedKey?.group?.platform || null"
      :allow-messages-dispatch="selectedKey?.group?.allow_messages_dispatch || false"
      @close="closeUseKeyModal"
    >
      <template #footer-actions="{ selection }">
        <button v-if="selectedKey && isCodexQuickConfigPlatform(selectedKey.group?.platform)" class="btn btn-secondary" data-testid="quick-config-button" @click="openCodexQuickConfigModal(selectedKey, selection)">{{ t('keys.quickConfigure') }}</button>
        <button type="button" class="btn btn-secondary" data-testid="change-connection-key" @click="openConnectionPicker">{{ kc.changeKey }}</button>
      </template>
    </UseKeyModal>

    <CodexQuickConfigModal
      :show="showCodexQuickConfigModal"
      :api-key="selectedKey?.key || ''"
      :base-url="publicSettings?.api_base_url || ''"
      :site-name="publicSettings?.site_name"
      :platform="selectedCodexQuickConfigPlatform"
      :selection="quickConfigSelection"
      @close="closeCodexQuickConfigModal"
    />

    <!-- Group Selector Dropdown (Teleported to body to avoid overflow clipping) -->
    <Teleport to="body">
      <div
        v-if="groupSelectorKeyId !== null && dropdownPosition"
        ref="dropdownRef"
        data-testid="key-group-selector"
        class="animate-in fade-in slide-in-from-top-2 fixed z-[100000020] flex flex-col overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-black/5 transition-opacity duration-200 dark:bg-dark-800 dark:ring-white/10"
        style="pointer-events: auto !important;"
        :style="{
          top: dropdownPosition.top !== null ? dropdownPosition.top + 'px' : undefined,
          bottom: dropdownPosition.bottom !== null ? dropdownPosition.bottom + 'px' : undefined,
          left: dropdownPosition.left + 'px',
          width: dropdownPosition.width + 'px',
          maxHeight: dropdownPosition.maxHeight + 'px'
        }"
      >
        <!-- Search box -->
        <div class="shrink-0 border-b border-gray-100 p-2 dark:border-dark-700">
          <div class="relative">
            <svg class="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <label data-field-role="filter" class="block min-w-0 w-full">
              <span class="sr-only">{{ t('keys.searchGroup') }}</span>
              <input
              v-model="groupSearchQuery"
              type="text"
              class="w-full rounded-lg border border-gray-200 bg-gray-50 py-1.5 pl-8 pr-3 text-sm text-gray-900 placeholder-gray-400 outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 dark:border-dark-600 dark:bg-dark-700 dark:text-white dark:placeholder-gray-500 dark:focus:border-primary-600 dark:focus:ring-primary-600"
              :placeholder="t('keys.searchGroup')"
              @click.stop
            />
            </label>
          </div>
        </div>
        <!-- Group list -->
        <div class="min-h-0 max-h-80 overflow-y-auto p-1.5">
          <button
            v-for="option in filteredGroupOptions"
            :key="option.value ?? 'null'"
            @click="changeGroup(selectedKeyForGroup!, option.value)"
            :class="[
              'flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-colors',
              'border-b border-gray-100 last:border-0 dark:border-dark-700',
              selectedKeyForGroup?.group_id === option.value ||
              (!selectedKeyForGroup?.group_id && option.value === null)
                ? 'bg-primary-50 dark:bg-primary-900/20'
                : 'hover:bg-gray-100 dark:hover:bg-dark-700'
            ]"
            :title="option.description || undefined"
          >
            <GroupOptionItem
              v-bind="option.badge"
              :description="option.description"
              :selected="
                selectedKeyForGroup?.group_id === option.value ||
                (!selectedKeyForGroup?.group_id && option.value === null)
              "
            />
          </button>
          <!-- Empty state when search has no results -->
          <div v-if="filteredGroupOptions.length === 0" class="py-4 text-center text-sm text-gray-400 dark:text-gray-500">
            {{ groupPricingLoading ? t('common.loading') : groupPricing ? t('keys.noGroupFound') : workbenchCopy.pricingError }}
          </div>
        </div>
      </div>
    </Teleport>
  </AppLayout>
</template>

<script setup lang="ts">
import { getFloatingPanelPosition, type FloatingPanelPosition } from '@/utils/floatingPanel'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import Toggle from '@/components/common/Toggle.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, type ComponentPublicInstance } from 'vue'
import UserKeyRiskNotices from '@/features/ip-audit/UserKeyRiskNotices.vue'
	import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import type { CodexQuickConfigSelection } from '@/components/keys/keyConnection'
import { useKeyWorkspaceCopy } from '@/components/keys/keyWorkspaceCopy'
import KeyWorkbench from '@/components/keys/KeyWorkbench.vue'
import { keyWorkbenchText, type KeyWorkbenchRow } from '@/components/keys/keyWorkbenchTypes'
import ActivityIsland from '@/design/console/ActivityIsland.vue'
import { useDebounceFn, useEventListener } from '@vueuse/core'
	import { useAppStore } from '@/stores/app'
	import { useClipboard } from '@/composables/useClipboard'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { useTableColumns } from '@/composables/useTableColumns'
import ColumnSettings from '@/components/common/ColumnSettings.vue'

const { t, locale } = useI18n()
const sortToolbarTarget = ref<HTMLElement | null>(null)
const kc = useKeyConnectionCopy()
const kw = useKeyWorkspaceCopy()
const route = useRoute()
const router = useRouter()
const fullManagement = ref(!route || route.query?.view === 'table')
watch(() => route?.query?.view, (view) => {
  if (view === 'table') fullManagement.value = true
})
const mobileFiltersOpen = ref(false)
const activeSecondaryFilterCount = computed(() =>
  Number(filterGroupId.value !== null && filterGroupId.value !== '') +
  Number(Boolean(filterStatus.value)) +
  Number(usagePreset.value !== '30days')
)
const managementVisible = computed(() => fullManagement.value)
const workbenchCopy = computed(() => keyWorkbenchText(locale.value))
import { keysAPI, usageAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import BulkEditKeysModal from '@/components/keys/BulkEditKeysModal.vue'
	import KeyWorkspaceTable from '@/components/keys/KeyWorkspaceTable.vue'
	import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import ApiKeyModelPolicyDialog from '@/components/admin/user/ApiKeyModelPolicyDialog.vue'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
	import BaseDialog from '@/components/common/BaseDialog.vue'
	import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
	import EmptyState from '@/components/common/EmptyState.vue'
	import Select from '@/components/common/Select.vue'
	import SearchInput from '@/components/common/SearchInput.vue'
	import Icon from '@/components/icons/Icon.vue'
	import UseKeyModal from '@/components/keys/UseKeyModal.vue'
	import CodexQuickConfigModal from '@/components/keys/CodexQuickConfigModal.vue'
	import EndpointPopover from '@/components/keys/EndpointPopover.vue'
	import GroupBadge from '@/components/common/GroupBadge.vue'
import KeyAdditionalGroups from '@/components/keys/KeyAdditionalGroups.vue'
	import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
	import type { ApiKey, ApiKeyConcurrencySnapshot, Group, PublicSettings, UpdateApiKeyRequest } from '@/types'
import type { Column } from '@/components/common/types'
import type { BatchApiKeyUsageStats, BatchApiKeysUsageResponse } from '@/api/usage'
import { formatDateTime, formatDateLocalInput, getBrowserTimeZone } from '@/utils/format'
import { getDatePresetRange } from '@/utils/dateRange'
import { maskApiKey } from '@/utils/maskApiKey'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { platformBadgeLightClass } from '@/utils/platformColors'
import { KEY_GROUP_PROVIDERS, KEY_GROUP_PROVIDER_ICONS, getKeyGroupProvider, type KeyGroupProvider } from '@/utils/keyGroupProviders'
import { isCodexQuickConfigPlatform } from '@/utils/codexQuickConfig'
import { formatLocalMinute, parseLocalMinute } from '@/utils/dateRange'

const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard: clipboardCopy } = useClipboard()

const allColumns = computed<Column[]>(() => [
  { key: 'id', label: t('keys.id'), sortable: true },
  { key: 'name', label: t('common.name'), sortable: true },
  { key: 'key', label: t('keys.apiKey'), sortable: false },
  { key: 'group', label: t('keys.group'), sortable: true },
  { key: 'usage', label: t('keys.usage'), sortable: true },
  { key: 'current_concurrency', label: kw.value.concurrent, sortable: true },
  { key: 'status', label: t('common.status'), sortable: true },
  { key: 'actions', label: t('common.actions'), sortable: false },
  { key: 'rate_limit', label: t('keys.rateLimitColumn'), sortable: false },
  { key: 'last_used_at', label: t('keys.lastUsedAt'), sortable: true },
  { key: 'expires_at', label: t('keys.expiresAt'), sortable: true },
  { key: 'last_used_ip', label: t('keys.lastUsedIP'), sortable: false },
  { key: 'created_at', label: t('keys.created'), sortable: true }
])

const {
  columns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns
} = useTableColumns('table-columns:keys:v1', allColumns, {
  required: ['id', 'name', 'actions'],
  primary: ['id', 'name', 'key', 'group', 'usage', 'current_concurrency', 'status', 'actions']
})

const busyKeyIds = ref(new Set<number>())
function setKeyBusy(id: number, busy: boolean) {
  const next = new Set(busyKeyIds.value)
  if (busy) next.add(id)
  else next.delete(id)
  busyKeyIds.value = next
}
const renameKey = async (key: ApiKey, value: string): Promise<boolean> => {
  const name = value.trim()
  if (!key.key || key.pelican_self_test || !name || busyKeyIds.value.has(key.id)) return false
  if (name === key.name) return true
  setKeyBusy(key.id, true)
  try {
    const saved = await keysAPI.update(key.id, { name })
    if (disposed) return true
    if (appliedSearch || loading.value) {
      // The server matches both the key and its name. Recheck membership before offering actions.
      void resetApiKeys()
    } else {
      apiKeys.value = apiKeys.value.map(item => item.id === key.id ? { ...item, ...saved } : item)
      if (sortState.value.sort_by === 'name' || refreshing.value || loadingMore.value) void loadApiKeys()
    }
    appStore.showSuccess(t('keys.keyUpdatedSuccess'))
    return true
  } catch {
    appStore.showError(t('keys.failedToSave'))
    return false
  } finally {
    setKeyBusy(key.id, false)
  }
}
const selectedIds = ref<number[]>([])
const showBulkEditModal = ref(false)
const selectedApiKeys = computed(() => apiKeys.value.filter((key) => selectedIds.value.includes(key.id)))

const handleSelectionChange = (ids: Array<string | number>) => {
  const visibleIds = new Set(apiKeys.value.filter(key => key.key).map(key => key.id))
  selectedIds.value = [...new Set(ids.map(Number))].filter((id) => visibleIds.has(id))
}

const handleBulkUpdated = (succeededIds: number[]) => {
  const succeeded = new Set(succeededIds)
  selectedIds.value = selectedIds.value.filter((id) => !succeeded.has(id))
  loadApiKeys()
}

const groupPricing = ref<{ groups: Group[]; rates: Record<number, number> }>()
const groups = computed(() => groupPricing.value?.groups ?? [])
const userGroupRates = computed(() => groupPricing.value?.rates ?? {})
const submitting = ref(false)
const now = ref(new Date())
let resetTimer: ReturnType<typeof setInterval> | null = null
const usageStats = ref<Record<string, BatchApiKeyUsageStats>>({})
const pendingUsage = ref(new Map<number, symbol>())
const failedUsage = ref(new Set<number>())
let usageController = new AbortController()
const defaultUsageRange = getDatePresetRange('30days', now.value)!
let usageDay = defaultUsageRange.end
let usageTimezone = getBrowserTimeZone()
const usageEndDate = ref(defaultUsageRange.end)
const usageStartDate = ref(defaultUsageRange.start)
const usagePreset = ref<string | null>('30days')
const formatUsageCost = (keyID: number, field: 'today_actual_cost' | 'total_actual_cost', digits = 4) => {
  const value = usageStats.value[keyID]?.[field]
  if (value == null || !Number.isFinite(value)) return '—'
  // Use receipt precision only when the normal display would round a charge to zero.
  if (value > 0 && value < 0.5 / 10 ** digits) return usageCharge(value)
  return '$' + formatDisplayAmount(value, digits)
}
const onUsageDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
  if (!range.startDate || !range.endDate || range.startDate > range.endDate) {
    appStore.showError(t('keys.invalidUsageDateRange'))
    return
  }
  usageStartDate.value = range.startDate
  usageEndDate.value = range.endDate
  usagePreset.value = range.preset
  selectedIds.value = []
  void resetApiKeys()
}

// Policy and counts always belong to one completed refresh, never to editable key data.
const concurrencyState = ref<{
  snapshot: ApiKeyConcurrencySnapshot | null
  status: 'loading' | 'ready' | 'stale' | 'error'
}>({ snapshot: null, status: 'loading' })
const queuePolicy = computed(() => concurrencyState.value.snapshot?.queue_policy)
const concurrencyRows = computed(() => {
  const counts = new Map(concurrencyState.value.snapshot?.items.map(item => [item.id, item]))
  return Object.fromEntries(apiKeys.value.map(key => {
    const count = counts.get(key.id)
    const current = count?.current_concurrency
    const waiting = count?.current_waiting
    const known = typeof current === 'number' && typeof waiting === 'number'
    const status = concurrencyState.value.status
    const limit = key.concurrency_limit
    return [key.id, {
      limit,
      current,
      waiting,
      concurrencyFull: status === 'ready' && typeof current === 'number' && limit > 0 && current >= limit,
      full: status === 'ready' && known && limit > 0 &&
        (queuePolicy.value?.max_waiting ?? 0) > 0 && waiting >= queuePolicy.value!.max_waiting,
      notice: status === 'stale' && count ? t('keys.concurrencyStale') :
        !known ? t(status === 'loading' ? 'keys.concurrencyLoading' : 'keys.concurrencyUnavailable') : '',
    }]
  }))
})
let concurrencyTimer: ReturnType<typeof setTimeout> | null = null
let usageTimer: ReturnType<typeof setInterval> | null = null
let usagePoll: AbortController | null = null
let concurrencyController: AbortController | null = null
let disposed = false

const stopConcurrencyRefresh = () => {
  if (concurrencyTimer) clearTimeout(concurrencyTimer)
  concurrencyTimer = null
  concurrencyController?.abort()
  concurrencyState.value = {
    ...concurrencyState.value,
    status: concurrencyState.value.snapshot ? 'stale' : 'loading',
  }
}

const refreshConcurrency = async () => {
  if (disposed || document.hidden || navigator.onLine === false || !concurrencyScope.value || concurrencyController) return
  const controller = new AbortController()
  concurrencyController = controller
  const ids = concurrencyScope.value === 'counts' ? apiKeys.value.map(key => key.id) : []
  try {
    let snapshot: ApiKeyConcurrencySnapshot | null = null
    // Configured page sizes can exceed the endpoint's 100-ID limit; read serially.
    for (let offset = 0; offset < Math.max(ids.length, 1); offset += 100) {
      const result = await keysAPI.getConcurrency(ids.slice(offset, offset + 100), { signal: controller.signal })
      if (controller.signal.aborted) return
      if (snapshot) {
        if (snapshot.queue_policy.max_waiting !== result.queue_policy.max_waiting ||
          snapshot.queue_policy.timeout_seconds !== result.queue_policy.timeout_seconds) {
          throw new Error('API key queue policy changed during the statistics refresh')
        }
        snapshot.items.push(...result.items)
      } else {
        snapshot = { queue_policy: result.queue_policy, items: [...result.items] }
      }
    }
    concurrencyState.value = { snapshot, status: 'ready' }
  } catch {
    if (!controller.signal.aborted) {
      concurrencyState.value = {
        ...concurrencyState.value,
        status: concurrencyState.value.snapshot ? 'stale' : 'error',
      }
    }
  } finally {
    concurrencyController = null
    if (controller.signal.aborted) void refreshConcurrency()
    else concurrencyTimer = setTimeout(refreshConcurrency, 5000)
  }
}

useEventListener(window, 'offline', pauseStats)

const sortState = ref({
  sort_by: 'usage',
  sort_order: 'desc' as 'asc' | 'desc'
})

// Filter state
const filterSearch = ref('')
let appliedSearch = ''
const filterStatus = ref('')
const filterGroupId = ref<string | number>('')

const showCreateModal = ref(false)
const showEditModal = ref(false)
const keyFormVisible = computed(() => showCreateModal.value || showEditModal.value)
const showModelPolicy = ref(false)
const showDeleteDialog = ref(false)
const showResetQuotaDialog = ref(false)
const showResetDailyDialog = ref(false)
const showResetRateLimitDialog = ref(false)
const showConnectionDialog = ref(false)
const connectionKey = ref<ApiKey | null>(null)
const connectionSearch = ref('')
const connectionQuery = ref('')
const connectionPickerActive = ref(false)
const connectionRouteLoading = ref(false)
const connectionRouteError = ref('')
const connectionList = useInfiniteList<ApiKey>({
  pageSize: 10,
  keyOf: key => key.id,
  fetchPage: (page, signal) => keysAPI.list(page, 10, {
    search: connectionQuery.value || undefined, sort_by: 'created_at', sort_order: 'desc'
  }, { signal }),
})
const { items: connectionKeys, hasMore: connectionHasMore } = connectionList
const connectionLoading = computed(() => connectionRouteLoading.value || connectionList.loading.value || connectionList.loadingMore.value)
const connectionError = computed(() => connectionRouteError.value || (connectionList.error.value ? (connectionList.error.value as Error)?.message || t('keys.failedToLoad') : ''))
const showUseKeyModal = ref(false)
const showCodexQuickConfigModal = ref(false)
const quickConfigSelection = ref<CodexQuickConfigSelection>()
const selectedKey = ref<ApiKey | null>(null)
watch(() => selectedKey.value?.key, () => { quickConfigSelection.value = undefined }, { flush: 'sync' })
const selectedCodexQuickConfigPlatform = computed(() => {
  const platform = selectedKey.value?.group?.platform
  return isCodexQuickConfigPlatform(platform) ? platform : null
})
const copiedKeyId = ref<number | null>(null)
let copiedKeyTimer: ReturnType<typeof setTimeout> | undefined
const groupSelectorKeyId = ref<number | null>(null)
const publicSettings = ref<PublicSettings | null>(null)
const multiGroupEnabled = computed(() => publicSettings.value?.api_key_multi_group_enabled !== false)
const publicSettingsLoading = ref(true)
const dropdownRef = ref<HTMLElement | null>(null)
const dropdownPosition = ref<FloatingPanelPosition | null>(null)
const groupButtonRefs = ref<Map<number, HTMLElement>>(new Map())

// Get the currently selected key for group change
const selectedKeyForGroup = computed(() => {
  if (groupSelectorKeyId.value === null) return null
  return apiKeys.value.find((k) => k.id === groupSelectorKeyId.value) || null
})

const setGroupButtonRef = (keyId: number, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) {
    groupButtonRefs.value.set(keyId, el)
  } else {
    groupButtonRefs.value.delete(keyId)
  }
}

const formData = ref({
  name: '',
  concurrency_limit: 0 as number | string,
  group_id: null as number | null,
  group_ids: [] as number[],
  force_openai_fast: false,
  status: 'active' as 'active' | 'inactive',
  use_custom_key: false,
  custom_key: '',
  enable_ip_restriction: false,
  ip_whitelist: '',
  ip_blacklist: '',
  // Quota settings (empty = unlimited)
  enable_quota: false,
  quota: null as number | null,
  // Rate limit settings
  enable_rate_limit: false,
  rate_limit_5h: null as number | null,
  rate_limit_1d: null as number | null,
  rate_limit_7d: null as number | null,
  enable_expiration: false,
  expiration_preset: 'custom' as '7' | '30' | '90' | 'custom',
  expiration_date: ''
})

const concurrencyLimitError = computed(() => {
  const limit = Number(formData.value.concurrency_limit)
  return Number.isSafeInteger(limit) && limit >= 0 ? '' : t('keys.concurrencyLimitInvalid')
})

const queueApplicable = computed(() => !concurrencyLimitError.value && Number(formData.value.concurrency_limit) > 0)
const queuePolicyDescription = computed(() => {
  if (!queueApplicable.value) return t('keys.queueNotApplicable')
  if (!queuePolicy.value) return t(concurrencyState.value.status === 'loading' ? 'keys.queuePolicyLoading' : 'keys.queuePolicyUnavailable')
  if (queuePolicy.value.max_waiting === 0) return t('keys.queuePolicyOff')
  return t('keys.queuePolicy', { max: queuePolicy.value.max_waiting, seconds: queuePolicy.value.timeout_seconds })
})

// 自定义Key验证
const customKeyError = computed(() => {
  if (!formData.value.use_custom_key || !formData.value.custom_key) {
    return ''
  }
  const key = formData.value.custom_key
  if (key.length < 16) {
    return t('keys.customKeyTooShort')
  }
  // 检查字符：只允许字母、数字、下划线、连字符
  if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
    return t('keys.customKeyInvalidChars')
  }
  return ''
})

const statusOptions = computed(() => [
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') }
])

const shouldSubmitEditStatus = (key: ApiKey, status: 'active' | 'inactive') => {
  if (key.status === 'quota_exhausted' || key.status === 'expired') {
    return status === 'active'
  }
  return true
}

// Filter dropdown options
const groupFilterOptions = computed(() => [
  { value: '', label: t('keys.allGroups') },
  { value: 0, label: t('keys.noGroup') },
  ...groups.value.map((g) => ({ value: g.id, label: g.name }))
])

const statusFilterOptions = computed(() => [
  { value: '', label: t('keys.allStatus') },
  { value: 'active', label: t('keys.status.active') },
  { value: 'inactive', label: t('keys.status.inactive') },
  { value: 'quota_exhausted', label: t('keys.status.quota_exhausted') },
  { value: 'expired', label: t('keys.status.expired') }
])

const onFilterChange = () => {
  selectedIds.value = []
  resetApiKeys()
}

const onGroupFilterChange = (value: string | number | boolean | null) => {
  filterGroupId.value = value as string | number
  onFilterChange()
}

const onStatusFilterChange = (value: string | number | boolean | null) => {
  filterStatus.value = value as string
  onFilterChange()
}

const groupOptions = computed(() =>
  groups.value.map((group) => ({
    value: group.id,
    label: group.name,
    description: group.description,
    badge: {
      name: group.name,
      platform: group.platform,
      subscriptionType: group.subscription_type,
      rateMultiplier: group.rate_multiplier,
      userRateMultiplier: userGroupRates.value[group.id] ?? null,
      peakRateEnabled: group.peak_rate_enabled,
      peakStart: group.peak_start,
      peakEnd: group.peak_end,
      peakRateMultiplier: group.peak_rate_multiplier
    }
  }))
)
type GroupOption = (typeof groupOptions.value)[number]

function keyGroupBadge(group: Group) {
  // The key's embedded group may predate the current pricing or no longer be available.
  return groupOptions.value.find(option => option.value === group.id)?.badge
    ?? { name: group.name, platform: group.platform, showRate: false }
}

const createProvider = ref<KeyGroupProvider>('anthropic')
const createProviderOptions = computed(() => KEY_GROUP_PROVIDERS.map((value) => ({
  value,
  label: t(`keys.providers.${value}`),
  count: groups.value.filter((group) => getKeyGroupProvider(group.platform) === value).length
})))

const formGroupOptions = computed(() => showEditModal.value
  ? groupOptions.value
  : groupOptions.value.filter(option => getKeyGroupProvider(option.badge.platform) === createProvider.value)
)

const selectCreateProvider = (provider: KeyGroupProvider) => {
  if (createProvider.value === provider) return
  createProvider.value = provider
  formData.value.group_id = null
}

// Also handles groups arriving after the create dialog has already opened.
watch([showCreateModal, createProviderOptions], ([isOpen, providers], [wasOpen]) => {
  if (!isOpen) return
  if (!wasOpen || !providers.some((provider) => provider.value === createProvider.value && provider.count > 0)) {
    selectCreateProvider(providers.find((provider) => provider.count > 0)?.value ?? 'anthropic')
  }
  if (!formGroupOptions.value.some((group) => group.value === formData.value.group_id)) {
    formData.value.group_id = null
  }
})

// Group dropdown search
const groupSearchQuery = ref('')
const filteredGroupOptions = computed(() => {
  const query = groupSearchQuery.value.trim().toLowerCase()
  if (!query) return groupOptions.value
  return groupOptions.value.filter((opt) => {
    return opt.label.toLowerCase().includes(query) ||
      (opt.description && opt.description.toLowerCase().includes(query))
  })
})

const copyToClipboard = async (text: string, keyId: number) => {
  const success = await clipboardCopy(text, t('keys.copied'))
  if (success) {
    copiedKeyId.value = keyId
    if (copiedKeyTimer) clearTimeout(copiedKeyTimer)
    copiedKeyTimer = setTimeout(() => {
      copiedKeyId.value = null
    }, 1800)
  }
}

const isAbortError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const { name, code } = error as { name?: string; code?: string }
  return name === 'AbortError' || code === 'ERR_CANCELED'
}

const keyPageSize = 50
const usageBatchSize = 100 // Maximum IDs accepted by dashboard/api-keys-usage.
const usageRange = () => ({ start_date: usageStartDate.value, end_date: usageEndDate.value, timezone: usageTimezone })

type UsageQuotas = NonNullable<BatchApiKeysUsageResponse['quotas']>

function applyUsageQuota(key: ApiKey, quota: UsageQuotas[string] | undefined) {
  if (!quota) return
  key.quota = quota.quota
  key.quota_used = quota.quota_used
  key.rate_limit_1d = quota.rate_limit_1d
  key.usage_1d = quota.usage_1d
  key.status = quota.status
}

function stopUsagePoll() {
  usagePoll?.abort()
  usagePoll = null
}

function pauseStats() {
  stopConcurrencyRefresh()
  stopUsagePoll()
  usageController.abort()
  usageController = new AbortController()
}

// Refresh the committed window independently of concurrency, without clearing amounts or drafts.
async function pollUsage() {
  if (disposed || document.hidden || navigator.onLine === false || usagePoll || pendingUsage.value.size ||
      loading.value || loadingMore.value || refreshing.value || !apiKeys.value.length) return
  const controller = new AbortController()
  usagePoll = controller
  const { signal } = controller
  const ids = apiKeys.value.map(key => key.id)
  const range = usageRange()
  const stats: BatchApiKeysUsageResponse['stats'] = {}
  const quotas: UsageQuotas = {}
  try {
    for (let offset = 0; offset < ids.length; offset += usageBatchSize) {
      const response = await usageAPI.getDashboardApiKeysUsage(ids.slice(offset, offset + usageBatchSize), { signal, ...range })
      if (signal.aborted) return
      Object.assign(stats, response.stats)
      Object.assign(quotas, response.quotas)
    }
    for (const key of apiKeys.value) {
      const row = stats[key.id]
      if (Number.isFinite(row?.today_actual_cost) && Number.isFinite(row?.total_actual_cost)) {
        usageStats.value[key.id] = row
        failedUsage.value.delete(key.id)
      }
      applyUsageQuota(key, quotas[key.id])
    }
  } catch {
    // A background failure keeps the last published amounts until the next tick.
  } finally {
    if (usagePoll === controller) usagePoll = null
  }
}

async function loadKeyUsage(keyIds: number[], range: ReturnType<typeof usageRange>) {
  const { signal } = usageController
  const requested = new Map(apiKeys.value.map(key => [key.id, key]))
  const batch = Symbol()
  const isCurrent = (id: number) => !signal.aborted && pendingUsage.value.get(id) === batch
  for (const id of keyIds) {
    pendingUsage.value.set(id, batch)
    failedUsage.value.delete(id)
    delete usageStats.value[id]
  }
  try {
    const { stats, quotas } = await usageAPI.getDashboardApiKeysUsage(keyIds, { signal, ...range })
    if (signal.aborted) return
    for (const key of apiKeys.value) {
      if (isCurrent(key.id) && requested.get(key.id) === key) applyUsageQuota(key, quotas?.[key.id])
    }
    for (const id of keyIds) {
      if (!isCurrent(id)) continue
      const row = stats?.[id]
      if (row) usageStats.value[id] = row
      if (!Number.isFinite(row?.today_actual_cost) || !Number.isFinite(row?.total_actual_cost)) {
        failedUsage.value.add(id)
      }
    }
  } catch (error) {
    if (isAbortError(error)) return
    const failed = keyIds.filter(isCurrent)
    if (!failed.length) return
    for (const id of failed) failedUsage.value.add(id)
    console.error('Failed to load usage stats:', error)
    appStore.showError(t('keys.failedToLoadUsage'))
  } finally {
    for (const id of keyIds) if (isCurrent(id)) pendingUsage.value.delete(id)
  }
}

function loadUsageBatches(ids: number[]) {
  stopUsagePoll()
  const range = usageRange()
  for (let offset = 0; offset < ids.length; offset += usageBatchSize) {
    void loadKeyUsage(ids.slice(offset, offset + usageBatchSize), range)
  }
}
const retryUsage = () => loadUsageBatches(Array.from(failedUsage.value))

const {
  items: apiKeys, loading, loadingMore, refreshing, error: listError, hasMore: hasMoreKeys,
  reset: resetKeys, refresh: refreshKeys, loadMore: appendKeys, retry: retryKeyPage,
} = useInfiniteList<ApiKey>({
  pageSize: keyPageSize,
  keyOf: key => key.id,
  fetchPage: async (page, listSignal) => {
    stopUsagePoll()
    if (page === 1) {
      usageController.abort()
      usageController = new AbortController()
      pendingUsage.value.clear()
      failedUsage.value.clear()
    }
    const result = await keysAPI.list(page, keyPageSize, {
      search: appliedSearch || undefined,
      status: filterStatus.value || undefined,
      group_id: filterGroupId.value === '' ? undefined : filterGroupId.value,
      sort_by: sortState.value.sort_by,
      sort_order: sortState.value.sort_order,
      ...(sortState.value.sort_by === 'usage' ? usageRange() : {}),
    }, { signal: listSignal })
    // Managed self-test keys must stay read-only even if a response includes key material.
    return {
      ...result,
      items: result.items.map(key => key.pelican_self_test && key.key ? { ...key, key: '' } : key),
    }
  },
  onLoaded(keys, operation) {
    // A failed multi-page refresh keeps the previous rows and their amounts together.
    if (operation === 'refresh') usageStats.value = {}
    if (showEditModal.value && selectedKey.value) {
      const fresh = apiKeys.value.find(key => key.id === selectedKey.value?.id)
      if (fresh) selectedKey.value = fresh
    }
    if (usageTimer) clearInterval(usageTimer)
    usageTimer = setInterval(() => {
      if (!refreshUsageCalendar()) void pollUsage()
    }, 5000)
    loadUsageBatches(keys.map(key => key.id))
  },
})

// A standalone editor needs only the shared policy. Counts belong to the committed table window.
const concurrencyScope = computed(() => {
  if (managementVisible.value && apiKeys.value.length) {
    return loadingMore.value || refreshing.value ? undefined : 'counts'
  }
  return keyFormVisible.value && queueApplicable.value ? 'policy' : undefined
})
watch(concurrencyScope, () => {
  stopConcurrencyRefresh()
  void refreshConcurrency()
})

async function updateKeyList(load: () => Promise<void>) {
  // A draft typed during the debounce belongs to a new window, never to page N of the old one.
  if (filterSearch.value !== appliedSearch) {
    appliedSearch = filterSearch.value
    selectedIds.value = []
    load = resetKeys
  }
  if (load === resetKeys) {
    pendingUsage.value.clear()
    usageStats.value = {}
  }
  await load()
  if (disposed || loading.value || loadingMore.value || refreshing.value) return
  handleSelectionChange(selectedIds.value)
}
const loadApiKeys = () => updateKeyList(refreshKeys)

function refreshUsageCalendar() {
  if (document.hidden || navigator.onLine === false) return
  now.value = new Date()
  const today = formatDateLocalInput(now.value)
  const timezone = getBrowserTimeZone()
  if (today === usageDay && timezone === usageTimezone) return
  usageDay = today
  usageTimezone = timezone
  const preset = usagePreset.value && getDatePresetRange(usagePreset.value, now.value)
  if (preset) {
    usageStartDate.value = preset.start
    usageEndDate.value = preset.end
  }
  // Even a fixed historical range includes a separate spending-today field.
  usageStats.value = {}
  void loadApiKeys()
  return true
}

let usagePaused = document.hidden
useConsoleResume(reason => {
  const resumeUsage = usagePaused
  usagePaused = false
  if (!refreshUsageCalendar()) {
    if (reason === 'stale') void loadApiKeys()
    else if (reason === 'online' && listError.value) void retryKeys()
    else if (pendingUsage.value.size && (resumeUsage || reason === 'online')) loadUsageBatches([...pendingUsage.value.keys()])
    else if (reason === 'online' && failedUsage.value.size) retryUsage()
    else if (resumeUsage) void pollUsage()
  }
  if (!concurrencyTimer) void refreshConcurrency()
}, () => {
  usagePaused = true
  pauseStats()
})

const resetApiKeys = () => updateKeyList(resetKeys)
const loadMoreKeys = () => updateKeyList(appendKeys)
const retryKeys = () => updateKeyList(retryKeyPage)
watch(listError, error => { if (error) appStore.showError(t('keys.failedToLoad')) })

// Keep directory rows stable across appends. Only mounted rows and the selected
// detail read their live amounts, status and translated fields.
const directoryRows = new WeakMap<ApiKey, KeyWorkbenchRow>()
function directoryRow(key: ApiKey): KeyWorkbenchRow {
  const cached = directoryRows.get(key)
  if (cached) return cached
  const amount = computed(() => formatUsageCost(key.id, 'today_actual_cost'))
  const row: KeyWorkbenchRow = {
    id: key.id,
    name: key.name,
    managed: !key.key,
    get maskedKey() {
      if (key.pelican_self_test) return t('pelicanTests.self.managedKey')
      return key.key ? maskApiKey(key.key) : t('apps.managed')
    },
    get quotaUsed() { return key.quota_used },
    get quotaLimit() { return key.quota },
    get groupName() { return key.group?.name || t('keys.noGroup') },
    get statusLabel() { return dailyExhausted(key) ? t('keys.dailyExhausted') : t(`keys.status.${key.status}`) },
    get active() { return key.status === 'active' },
    get busy() { return busyKeyIds.value.has(key.id) || (!!key.pelican_self_test && handleDeleteAction.busy.value) },
    get usagePending() { return pendingUsage.value.has(key.id) },
    get usageLabel() { return amount.value },
    get expiryLabel() { return key.expires_at ? formatDateTime(key.expires_at) : t('keys.noExpiration') },
  }
  directoryRows.set(key, row)
  return row
}
const workbenchRows = computed(() => apiKeys.value.map(directoryRow))
const pelicanKeyIds = computed(() => new Set(apiKeys.value.filter(key => key.pelican_self_test).map(key => key.id)))
const hasWorkbenchFilters = computed(() => Boolean(filterSearch.value || filterStatus.value || filterGroupId.value !== ''))
const activityKind = computed(() => {
  if (listError.value) return 'warning'
  if (loading.value || loadingMore.value || refreshing.value) return 'working'
  return 'idle'
})
const activityLabel = computed(() => {
  const copy = workbenchCopy.value
  if (listError.value) return copy.error
  if (activityKind.value === 'working') return copy.loading
  return selectedIds.value.length ? copy.selected(selectedIds.value.length) : copy.loaded(apiKeys.value.length)
})
const activityDetail = computed(() => {
  if (listError.value) return apiKeys.value.length ? workbenchCopy.value.partialError : undefined
  if (activityKind.value === 'working') return undefined
  return workbenchCopy.value.activeCount(workbenchRows.value.filter(key => key.active).length)
})

function applyPendingSearch() {
  if (filterSearch.value !== appliedSearch) onFilterChange()
}
function toggleManagement() {
  applyPendingSearch()
  fullManagement.value = !fullManagement.value
}
const applyWorkbenchSearch = useDebounceFn((value: string) => {
  if (!disposed && filterSearch.value === value) applyPendingSearch()
}, 300)
function updateWorkbenchSearch(value: string) {
  filterSearch.value = value
  void applyWorkbenchSearch(value)
}
function clearWorkbenchFilters() {
  filterSearch.value = ''
  filterGroupId.value = ''
  filterStatus.value = ''
  onFilterChange()
}
function toggleWorkbenchSelection(id: number) {
  const ids = selectedIds.value
  handleSelectionChange(ids.includes(id) ? ids.filter(selected => selected !== id) : [...ids, id])
}
function onWorkbenchAction(action: 'connect' | 'edit' | 'usage' | 'delete-pelican', id: number) {
  const key = apiKeys.value.find(item => item.id === id)
  if (!key) return
  if (action === 'delete-pelican') {
    if (key.pelican_self_test && !busyKeyIds.value.has(id)) confirmDelete(key)
    return
  }
  if (key.pelican_self_test) return
  if (action === 'usage') {
    void viewKeyRequests(key)
    return
  }
  if (!key.key || busyKeyIds.value.has(id)) return
  if (action === 'edit') editKey(key)
  else if (key.status === 'active') openConnection(key)
}

const groupPricingRequest = shallowRef<AbortController>()
const groupPricingLoading = computed(() => !!groupPricingRequest.value)

const loadGroupPricing = async () => {
  groupPricingRequest.value?.abort()
  const controller = new AbortController()
  groupPricingRequest.value = controller
  try {
    const [availableGroups, rates] = await Promise.all([
      userGroupsAPI.getAvailable(controller.signal),
      userGroupsAPI.getUserGroupRates(controller.signal)
    ])
    if (controller.signal.aborted) return
    // Apply both together so a failed refresh cannot mix new defaults with old overrides.
    groupPricing.value = { groups: availableGroups, rates }
  } catch (error) {
    if (controller.signal.aborted) return
    controller.abort()
    console.error('Failed to load group pricing:', error)
    if (!keyFormVisible.value || groupPricing.value) appStore.showError(workbenchCopy.value.pricingError)
  } finally {
    if (groupPricingRequest.value === controller) groupPricingRequest.value = undefined
  }
}

const refreshPage = async () => {
  await Promise.all([loadApiKeys(), loadGroupPricing()])
}

const loadPublicSettings = async () => {
  try {
    publicSettings.value = await appStore.fetchPublicSettings()
  } catch (error) {
    console.error('Failed to load public settings:', error)
  } finally {
    publicSettingsLoading.value = false
  }
}

const clearConnectionQuery = () => {
  if (!route?.query || !['create', 'connect', 'key', 'key_id'].some((key) => key in route.query)) return
  const query = { ...route.query }
  delete query.create
  delete query.connect
  delete query.key
  delete query.key_id
  void router.replace({ path: route.path, query })
}
const loadConnectionKeys = () => {
  connectionQuery.value = connectionSearch.value.trim()
  connectionPickerActive.value = true
  connectionRouteError.value = ''
  return connectionList.reset()
}
const retryConnectionKeys = () => connectionPickerActive.value ? connectionList.retry() : applyConnectionRoute()
const openConnectionPicker = () => {
  ++connectionRouteRequest
  connectionRouteLoading.value = false
  connectionKey.value = null
  showUseKeyModal.value = false
  selectedKey.value = null
  showConnectionDialog.value = true
  void loadConnectionKeys()
}
const openConnection = (key: ApiKey) => {
  if (key.pelican_self_test || !key.key) {
    connectionRouteError.value = t(key.pelican_self_test ? 'pelicanTests.self.managedKey' : 'apps.managed')
    return
  }
  ++connectionRouteRequest
  connectionRouteLoading.value = false
  connectionPickerActive.value = false
  connectionList.cancel()
  connectionKey.value = key
  showConnectionDialog.value = false
  openUseKeyModal(key)
}
const closeConnection = () => {
  showConnectionDialog.value = false
  connectionKey.value = null
  connectionList.cancel()
  ++connectionRouteRequest
  connectionRouteLoading.value = false
  clearConnectionQuery()
}
const createFromConnection = () => {
  closeConnection()
  showCreateModal.value = true
}
const viewKeyRequests = (key: ApiKey) => router.push({ path: '/usage', query: { view: 'records', api_key_id: String(key.id), appearance: 'prism' } })
let connectionRouteRequest = 0
const applyConnectionRoute = async () => {
  const request = ++connectionRouteRequest
  if (route?.query?.create === '1') {
    showCreateModal.value = true
    clearConnectionQuery()
    return
  }
  if (route?.query?.connect !== '1') return
  const id = Number(route.query.key_id ?? route.query.key)
  if (!Number.isSafeInteger(id) || id <= 0) {
    openConnectionPicker()
    return
  }
  // Resolve the requested object through the authenticated API, regardless of list filters/page.
  showUseKeyModal.value = false
  selectedKey.value = null
  connectionKey.value = null
  connectionPickerActive.value = false
  connectionList.clear()
  connectionRouteError.value = ''
  connectionRouteLoading.value = true
  showConnectionDialog.value = true
  try {
    const key = await keysAPI.getById(id)
    if (request === connectionRouteRequest && !disposed) openConnection(key)
  } catch (error: any) {
    if (request === connectionRouteRequest) connectionRouteError.value = error?.message || t('keys.failedToLoad')
  } finally {
    if (request === connectionRouteRequest) connectionRouteLoading.value = false
  }
}
watch(() => [route?.query?.create, route?.query?.connect, route?.query?.key, route?.query?.key_id], () => { void applyConnectionRoute() })

const openUseKeyModal = (key: ApiKey) => {
  selectedKey.value = key
  showUseKeyModal.value = true
}

const openCodexQuickConfigModal = (key: ApiKey, selection?: CodexQuickConfigSelection) => {
  selectedKey.value = key
  quickConfigSelection.value = selection
  showUseKeyModal.value = false
  showCodexQuickConfigModal.value = true
}

const closeUseKeyModal = () => {
  showUseKeyModal.value = false
  selectedKey.value = null
  closeConnection()
}

const closeCodexQuickConfigModal = () => {
  showCodexQuickConfigModal.value = false
  quickConfigSelection.value = undefined
  selectedKey.value = connectionKey.value
  showUseKeyModal.value = !!connectionKey.value
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  selectedIds.value = []
  sortState.value.sort_by = key
  sortState.value.sort_order = order
  resetApiKeys()
}

const selectedFormGroupIDs = (): number[] => [...new Set([
  ...(formData.value.group_id === null ? [] : [formData.value.group_id]),
  ...formData.value.group_ids.filter(id => id !== formData.value.group_id)
])]

const canForceOpenAIFast = computed(() => {
  const groupIds = multiGroupEnabled.value ? selectedFormGroupIDs() : [formData.value.group_id]
  return groups.value.some(group => groupIds.includes(group.id) && group.platform === 'openai')
})

const editKey = (key: ApiKey) => {
  selectedKey.value = key
  const hasIPRestriction = (key.ip_whitelist?.length > 0) || (key.ip_blacklist?.length > 0)
  const hasExpiration = !!key.expires_at
  formData.value = {
    name: key.name,
    concurrency_limit: key.concurrency_limit ?? 0,
    group_id: key.group_id,
    group_ids: (key.group_ids ?? []).filter(id => id !== key.group_id),
    force_openai_fast: key.force_openai_fast ?? false,
    status: key.status === 'quota_exhausted' || key.status === 'expired' ? 'inactive' : key.status,
    use_custom_key: false,
    custom_key: '',
    enable_ip_restriction: hasIPRestriction,
    ip_whitelist: (key.ip_whitelist || []).join('\n'),
    ip_blacklist: (key.ip_blacklist || []).join('\n'),
    enable_quota: key.quota > 0,
    quota: key.quota > 0 ? key.quota : null,
    enable_rate_limit: (key.rate_limit_5h > 0) || (key.rate_limit_7d > 0),
    rate_limit_5h: key.rate_limit_5h || null,
    rate_limit_1d: key.rate_limit_1d || null,
    rate_limit_7d: key.rate_limit_7d || null,
    enable_expiration: hasExpiration,
    expiration_preset: 'custom',
    expiration_date: key.expires_at ? formatLocalMinute(new Date(key.expires_at)) : ''
  }
  showEditModal.value = true
}

const applyUpdatedKey = (key: ApiKey) => {
  stopUsagePoll()
  // Preserve unsaved name/group edits in the main key form.
  if (selectedKey.value?.id === key.id) selectedKey.value = key
  const index = apiKeys.value.findIndex(item => item.id === key.id)
  if (index !== -1) apiKeys.value[index] = key
}

const toggleKeyStatus = async (key: ApiKey) => {
  if (!['active', 'inactive'].includes(key.status) || busyKeyIds.value.has(key.id)) return
  const newStatus = key.status === 'active' ? 'inactive' : 'active'
  setKeyBusy(key.id, true)
  try {
    await keysAPI.toggleStatus(key.id, newStatus)
    appStore.showSuccess(newStatus === 'active' ? t('keys.keyEnabledSuccess') : t('keys.keyDisabledSuccess'))
    await loadApiKeys()
  } catch {
    appStore.showError(t('keys.failedToUpdateStatus'))
  } finally {
    setKeyBusy(key.id, false)
  }
}

const updateGroupDropdownPosition = () => {
  if (groupSelectorKeyId.value === null) return
  const buttonEl = groupButtonRefs.value.get(groupSelectorKeyId.value)
  if (!buttonEl) return
  dropdownPosition.value = getFloatingPanelPosition(buttonEl.getBoundingClientRect(), window.innerWidth, window.innerHeight, {
    alignment: 'start', viewportPadding: 8, gap: 4, maxWidth: 380, maxHeightRatio: 1, minComfortableHeight: 400
  })
}

const openGroupSelector = (key: ApiKey) => {
  if (groupSelectorKeyId.value === key.id) {
    groupSelectorKeyId.value = null
    dropdownPosition.value = null
  } else {
    void loadGroupPricing()
    groupSelectorKeyId.value = key.id
    groupSearchQuery.value = ''
    updateGroupDropdownPosition()
  }
}

const changeGroup = async (key: ApiKey, newGroupId: number | null) => {
  groupSelectorKeyId.value = null
  dropdownPosition.value = null
  if (key.group_id === newGroupId || busyKeyIds.value.has(key.id)) return
  if ((key.group_ids?.length ?? 0) > 1) { editKey(key); return }
  setKeyBusy(key.id, true)
  try {
    await keysAPI.update(key.id, { group_id: newGroupId, ...(multiGroupEnabled.value ? { group_ids: newGroupId === null ? [] : [newGroupId] } : {}) })
    appStore.showSuccess(t('keys.groupChangedSuccess'))
    await loadApiKeys()
  } catch {
    appStore.showError(t('keys.failedToChangeGroup'))
  } finally {
    setKeyBusy(key.id, false)
  }
}

const closeGroupSelector = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  // Check if click is inside the dropdown or the trigger button
  if (!target.closest('.group\\/dropdown') && !dropdownRef.value?.contains(target)) {
    groupSelectorKeyId.value = null
    dropdownPosition.value = null
  }
}

const confirmDelete = (key: ApiKey) => {
  if (showDeleteDialog.value || handleDeleteAction.busy.value || (!key.key && !key.pelican_self_test)) return
  selectedKey.value = key
  showDeleteDialog.value = true
}

const handleSubmit = async () => {
  if (submitting.value) return
  if (concurrencyLimitError.value) {
    appStore.showError(concurrencyLimitError.value)
    return
  }
  // An empty input explicitly clears the saved key limit.
  const concurrencyLimit = Number(formData.value.concurrency_limit)

  // Validate group_id is required
  if (formData.value.group_id === null) {
    appStore.showError(t('keys.groupRequired'))
    return
  }

  // Validate custom key if enabled
  if (!showEditModal.value && formData.value.use_custom_key) {
    if (!formData.value.custom_key) {
      appStore.showError(t('keys.customKeyRequired'))
      return
    }
    if (customKeyError.value) {
      appStore.showError(customKeyError.value)
      return
    }
  }

  // Parse IP lists only if IP restriction is enabled
  const parseIPList = (text: string): string[] =>
    text.split('\n').map(ip => ip.trim()).filter(ip => ip.length > 0)
  const ipWhitelist = formData.value.enable_ip_restriction ? parseIPList(formData.value.ip_whitelist) : []
  const ipBlacklist = formData.value.enable_ip_restriction ? parseIPList(formData.value.ip_blacklist) : []

  // Calculate quota value (null/empty/0 = unlimited, stored as 0)
  const quota = formData.value.quota && formData.value.quota > 0 ? formData.value.quota : 0

  let expiresAt: string | undefined
  const localTime = formData.value.enable_expiration ? formData.value.expiration_date : ''
  if (showEditModal.value) {
    if (localTime) expiresAt = new Date(localTime).toISOString()
  } else if (formData.value.enable_expiration) {
    const expiration = parseLocalMinute(localTime)
    if (!expiration || expiration.getTime() <= Date.now()) {
      appStore.showError(t('keys.expirationMustBeFuture'))
      return
    }
    expiresAt = expiration.toISOString()
  }

  // The daily budget is independent of the 5h/7d switch.
  const { enable_rate_limit, rate_limit_5h, rate_limit_1d, rate_limit_7d } = formData.value
  const rateLimitData = {
    rate_limit_5h: enable_rate_limit ? rate_limit_5h || 0 : 0,
    rate_limit_1d: rate_limit_1d || 0,
    rate_limit_7d: enable_rate_limit ? rate_limit_7d || 0 : 0,
  }

  const submittedForm = formData.value
  submitting.value = true
  try {
    let created: ApiKey | undefined
    if (showEditModal.value && selectedKey.value) {
      const updates: UpdateApiKeyRequest = {
        name: formData.value.name,
        concurrency_limit: concurrencyLimit,
        group_id: formData.value.group_id,
        ...(multiGroupEnabled.value ? { group_ids: selectedFormGroupIDs() } : {}),
        ip_whitelist: ipWhitelist,
        ip_blacklist: ipBlacklist,
        quota: quota,
        expires_at: expiresAt ?? '',
        rate_limit_5h: rateLimitData.rate_limit_5h,
        rate_limit_1d: rateLimitData.rate_limit_1d,
        rate_limit_7d: rateLimitData.rate_limit_7d,
      }
      if (shouldSubmitEditStatus(selectedKey.value, formData.value.status)) {
        updates.status = formData.value.status
      }
      if (canForceOpenAIFast.value && formData.value.force_openai_fast !== (selectedKey.value.force_openai_fast ?? false)) {
        updates.force_openai_fast = formData.value.force_openai_fast
      }
      await keysAPI.update(selectedKey.value.id, updates)
    } else {
      const customKey = formData.value.use_custom_key ? formData.value.custom_key : undefined
      created = await keysAPI.create(
        formData.value.name,
        formData.value.group_id,
        customKey,
        ipWhitelist,
        ipBlacklist,
        quota,
        expiresAt,
        rateLimitData,
        concurrencyLimit,
        multiGroupEnabled.value ? selectedFormGroupIDs() : undefined,
        canForceOpenAIFast.value && formData.value.force_openai_fast ? true : undefined
      )
    }
    if (disposed) return
    void loadApiKeys()
    if (submittedForm !== formData.value) return
    appStore.showSuccess(t(created ? 'keys.keyCreatedSuccess' : 'keys.keyUpdatedSuccess'))
    closeModals()
    if (created) openConnection({ ...created, group: created.group ?? groups.value.find(group => group.id === created.group_id) })
  } catch (error: any) {
    if (disposed || submittedForm !== formData.value) return
    const errorMsg = error.response?.data?.detail || t('keys.failedToSave')
    appStore.showError(errorMsg)
  } finally {
    submitting.value = false
  }
}

/**
 * 处理删除 API Key 的操作
 * 优化：错误处理改进，优先显示后端返回的具体错误消息（如权限不足等），
 * 若后端未返回消息则显示默认的国际化文本
 */
function handleDelete() {
  return handleDeleteAction.run(async (isCurrent) => {
    const targetId = selectedKey.value?.id
    if (targetId == null) return
    const ownerId = authStore.user?.id

    try {
      await keysAPI.delete(targetId)
      if (disposed || ownerId !== authStore.user?.id) return
      // The dialog may have closed on navigation while this same table stayed mounted.
      apiKeys.value = apiKeys.value.filter(key => key.id !== targetId)
      handleSelectionChange(selectedIds.value)
      delete usageStats.value[targetId]
      void loadApiKeys()
      if (!isCurrent()) return
      appStore.showSuccess(t('keys.keyDeletedSuccess'))
      showDeleteDialog.value = false
    } catch (error: any) {
      if (!isCurrent()) return
      // 优先使用后端返回的错误消息，提供更具体的错误信息给用户
      const errorMsg = error?.message || t('keys.failedToDelete')
      appStore.showError(errorMsg)
    }
  })
}

const closeModals = () => {
  showModelPolicy.value = false
  showCreateModal.value = false
  showEditModal.value = false
  selectedKey.value = null
  formData.value = {
    name: '',
    concurrency_limit: 0,
    group_id: null,
    group_ids: [],
    force_openai_fast: false,
    status: 'active',
    use_custom_key: false,
    custom_key: '',
    enable_ip_restriction: false,
    ip_whitelist: '',
    ip_blacklist: '',
    enable_quota: false,
    quota: null,
    enable_rate_limit: false,
    rate_limit_5h: null,
    rate_limit_1d: null,
    rate_limit_7d: null,
    enable_expiration: false,
    expiration_preset: 'custom',
    expiration_date: ''
  }
}

// Show reset quota confirmation dialog
const confirmResetQuota = () => {
  showResetQuotaDialog.value = true
}

// Set expiration date based on quick select days
const setExpirationDays = (days: number) => {
  formData.value.expiration_preset = days.toString() as '7' | '30' | '90'
  const expDate = new Date()
  expDate.setDate(expDate.getDate() + days)
  formData.value.expiration_date = formatLocalMinute(expDate)
}

// Reset quota used for an API key
function resetQuotaUsed() {
  return resetQuotaUsedAction.run(async (isCurrent) => {
    const key = selectedKey.value
    if (!key) return
    try {
      const updatedKey = await keysAPI.update(key.id, { reset_quota: true })
      if (!isCurrent()) return
      showResetQuotaDialog.value = false
      appStore.showSuccess(t('keys.quotaResetSuccess'))
      if (key.status !== updatedKey.status) {
        formData.value.status = updatedKey.status === 'active' ? 'active' : 'inactive'
      }
      applyUpdatedKey(updatedKey)
    } catch (error: any) {
      if (!isCurrent()) return
      const errorMsg = error.response?.data?.detail || t('keys.failedToResetQuota')
      appStore.showError(errorMsg)
    }
  })
}

function resetDailyQuota() {
  return resetDailyQuotaAction.run(async (isCurrent) => {
    const key = selectedKey.value
    if (!key) return
    try {
      const updatedKey = await keysAPI.update(key.id, { reset_daily_quota: true })
      if (!isCurrent()) return
      applyUpdatedKey(updatedKey)
      showResetDailyDialog.value = false
      appStore.showSuccess(t('keys.dailyResetSuccess'))
    } catch (error: any) {
      if (isCurrent()) appStore.showError(error.response?.data?.detail || t('keys.dailyResetFailed'))
    }
  })
}

// Show reset rate limit confirmation dialog (from edit modal)
const confirmResetRateLimit = () => {
  showResetRateLimitDialog.value = true
}

// Show reset rate limit confirmation dialog (from table row)
const confirmResetRateLimitFromTable = (row: ApiKey) => {
  selectedKey.value = row
  showResetRateLimitDialog.value = true
}

// Reset rate limit usage for an API key
function resetRateLimitUsage() {
  return resetRateLimitUsageAction.run(async (isCurrent) => {
    const targetId = selectedKey.value?.id
    if (targetId == null) return
    try {
      const updatedKey = await keysAPI.update(targetId, { reset_rate_limit_usage: true })
      if (!isCurrent()) return
      applyUpdatedKey(updatedKey)
      appStore.showSuccess(t('keys.rateLimitResetSuccess'))
      showResetRateLimitDialog.value = false
    } catch (error: any) {
      if (!isCurrent()) return
      const errorMsg = error.response?.data?.detail || t('keys.failedToResetRateLimit')
      appStore.showError(errorMsg)
    }
  })
}

function dailyExhausted(key: ApiKey) {
  return key.status === 'active' && key.rate_limit_1d > 0 && key.usage_1d >= key.rate_limit_1d
}

function quotaColor(used: number, limit: number) {
  if (limit > 0 && used >= limit) return 'text-red-500'
  if (limit > 0 && used >= limit * 0.8) return 'text-yellow-500'
  return ''
}

// Beijing midnight is 16:00 UTC, independent of the browser time zone.
const beijingDay = (date: Date) => Math.floor((date.getTime() + 8 * 3600000) / 86400000)
const dailyCountdown = computed(() => {
  const midnight = (beijingDay(now.value) + 1) * 86400000 - 8 * 3600000
  const seconds = Math.ceil((midnight - now.value.getTime()) / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
})

function formatResetTime(resetAt: string | null): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  if (diff <= 0) return t('keys.resetNow')
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

onMounted(() => {
  const startProtectedReads = () => {
    void applyConnectionRoute()
    loadApiKeys()
    // Resolve direct creation first so the table and its dialog share one initial request.
    watch([managementVisible, showCreateModal, showEditModal], (visible, previous) => {
      if (!visible.some(Boolean)) groupPricingRequest.value?.abort()
      else if (visible.some((open, index) => open && !previous[index])) void loadGroupPricing()
    }, { immediate: true })
  }
  if (authStore.isSessionPending) {
    const stop = watch(() => authStore.isSessionPending, pending => {
      if (pending) return
      stop()
      if (authStore.isAuthenticated) startProtectedReads()
    })
  } else {
    startProtectedReads()
  }
  loadPublicSettings()
  document.addEventListener('click', closeGroupSelector)
  window.addEventListener('resize', updateGroupDropdownPosition)
  resetTimer = setInterval(() => {
    const previousDay = beijingDay(now.value)
    now.value = new Date()
    if (previousDay === beijingDay(now.value)) return
    showResetDailyDialog.value = false
    if (!apiKeys.value.some(key => key.rate_limit_1d > 0)) return
    stopUsagePoll()
    usageController.abort()
    usageController = new AbortController()
    pendingUsage.value.clear()
    if (!refreshUsageCalendar()) void pollUsage()
  }, 1000)
})

onUnmounted(() => {
  disposed = true
  groupPricingRequest.value?.abort()
  if (usageTimer) clearInterval(usageTimer)
  stopUsagePoll()
  usageController.abort()
  ++connectionRouteRequest
  connectionList.cancel()
  stopConcurrencyRefresh()
  document.removeEventListener('click', closeGroupSelector)
  window.removeEventListener('resize', updateGroupDropdownPosition)
  if (resetTimer) clearInterval(resetTimer)
  if (copiedKeyTimer) clearTimeout(copiedKeyTimer)
})

// Direct confirmations share one execution and stale-context contract.
const handleDeleteAction = useConfirmedAction(() => ({ active: showDeleteDialog.value, identity: selectedKey.value?.id }))
watch(() => ({ active: showDeleteDialog.value, identity: JSON.stringify(selectedKey.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showDeleteDialog.value = false } }, { flush: 'sync' })
const resetQuotaUsedAction = useConfirmedAction(() => ({ active: showResetQuotaDialog.value, identity: selectedKey.value?.id }))
watch(() => ({ active: showResetQuotaDialog.value, identity: JSON.stringify(selectedKey.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showResetQuotaDialog.value = false } }, { flush: 'sync' })
const resetDailyQuotaAction = useConfirmedAction(() => ({ active: showResetDailyDialog.value, identity: selectedKey.value?.id }))
watch(() => selectedKey.value?.id, () => { showResetDailyDialog.value = false }, { flush: 'sync' })
const resetRateLimitUsageAction = useConfirmedAction(() => ({ active: showResetRateLimitDialog.value, identity: selectedKey.value?.id }))
watch(() => ({ active: showResetRateLimitDialog.value, identity: JSON.stringify(selectedKey.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showResetRateLimitDialog.value = false } }, { flush: 'sync' })
</script>

<style scoped>
.keys-page-heading { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
.keys-page-heading h1 { margin: 0; }
.keys-primary-actions { display: flex; align-items: center; gap: 12px; }
.keys-table-tools { display: flex; align-items: center; gap: 12px; margin-left: auto; }
.keys-mobile-filter-btn { display: none; align-items: center; gap: 6px; min-height: 40px; padding-inline: 12px; }
.keys-filter-badge {
  display: inline-grid; place-content: center; min-width: 18px; height: 18px; padding-inline: 5px;
  border-radius: 999px; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums;
  background: var(--console-accent, var(--ritel-control-fill)); color: var(--console-on-accent, var(--ritel-on-control));
}
@media (max-width: 767px) {
  .keys-mobile-filter-btn { display: inline-flex; }
  .keys-secondary-filters:not([data-open='true']) { display: none; }
  .keys-page-heading { flex-direction: column; align-items: stretch; gap: 20px; }
  .keys-primary-actions { flex-wrap: wrap; }
  .keys-primary-actions .btn { flex: 1; }
  .keys-row-actions { flex-wrap: wrap; }
  .keys-endpoints { min-width: 0; max-width: 100%; }
  .keys-endpoints :deep(> div) { min-width: 0; max-width: 100%; flex-wrap: wrap; }
  .keys-endpoints :deep(code) { overflow-wrap: anywhere; }
}

:deep([data-field='current_concurrency']) {
  flex-wrap: wrap;
}

:deep([data-field='current_concurrency'] > div) {
  flex-shrink: 0;
  margin-left: auto;
}
.keys-key-copy{display:inline-flex;align-items:center;gap:6px;min-height:44px;max-width:100%;background:none;border:0;padding:0;color:var(--ritel-muted);font:12px var(--ritel-ui);cursor:pointer}
.keys-key-copy{min-width:108px;transition:color .15s}.keys-key-copy:hover,.keys-key-copy.is-copied{color:var(--ritel-fg)}.keys-key-copy:hover>span{text-decoration:underline;text-underline-offset:4px}.keys-key-copy.is-copied>span{text-decoration:none}
.keys-key-copy>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.keys-group-button{display:flex;align-items:center;gap:6px;min-height:44px;max-width:100%;border:0;background:none;padding:0;font:inherit;text-align:left;cursor:pointer}
.keys-group-button>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.keys-group-button>span:not(:first-child){flex:none;white-space:nowrap}.keys-group-button>svg{flex:none}
.keys-quota-used{font-weight:500}.keys-quota-total{color:var(--ritel-muted)}
.keys-concurrency-main{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;max-width:100%}.keys-waiting{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.keys-concurrency-notice{font-size:12px;line-height:1.35;white-space:normal;overflow-wrap:anywhere;color:var(--ritel-muted)}
.keys-row-actions{display:flex;align-items:center;justify-content:flex-end;gap:0}.keys-row-actions>button{display:inline-flex;align-items:center;justify-content:center;width:36px;min-height:44px;border:0;background:none;padding:0;color:var(--ritel-muted);font:inherit;cursor:pointer}.keys-row-actions>button:hover{color:var(--ritel-fg)}.keys-row-actions>button.keys-use-button{width:auto;min-height:36px;margin-right:8px;padding:6px 14px;gap:6px;border-radius:var(--ritel-radius-pill);background:var(--theme-control-fill);color:var(--theme-on-control);font-size:13px;font-weight:600;white-space:nowrap}.keys-row-actions>button.keys-use-button:hover{background:var(--theme-control-hover);color:var(--theme-on-control)}.keys-row-actions>button:last-child:hover{color:var(--ritel-field-danger)}
.keys-status-switch{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border:0;background:none;padding:0;cursor:pointer}.keys-switch-track{display:flex;align-items:center;width:32px;height:18px;border:1px solid var(--ritel-control-border);border-radius:999px;background:var(--ritel-surface-raised);padding:2px;box-sizing:border-box}.keys-switch-track>span{width:12px;height:12px;border-radius:50%;background:var(--ritel-muted);transition:transform .15s ease-out}.keys-status-switch[aria-checked=true] .keys-switch-track{background:#047857;border-color:#047857}.keys-status-switch[aria-checked=true] .keys-switch-track>span{transform:translateX(12px);background:#fffefa}.keys-blocked-status{min-height:44px;border:0;background:none;padding:0;font:inherit;font-size:12px;text-align:left;cursor:pointer}
.keys-extra-details{display:grid;grid-template-columns:1fr 1fr;gap:32px;padding-top:24px}.keys-extra-details h3{color:var(--ritel-muted);margin-bottom:10px}.keys-extra-groups{font-size:12px;color:var(--ritel-muted);margin-top:8px}.keys-usage-details{display:grid;gap:6px}.keys-usage-details>div{display:flex;align-items:baseline;gap:12px}.keys-usage-details dt{color:var(--ritel-muted)}.keys-usage-details dd{font-variant-numeric:tabular-nums}
.keys-key-copy:disabled,.keys-group-button:disabled,.keys-row-actions>button:disabled,.keys-status-switch:disabled{opacity:.5;cursor:wait}
@media(max-width:767px){.keys-extra-details{grid-template-columns:1fr;gap:24px}.keys-group-button{white-space:normal}.keys-row-actions{gap:0}}
@media(prefers-reduced-motion:reduce){.keys-switch-track>span{transition:none}}
</style>

<style>
:is(.dark, [data-theme='dark']) .keys-status-switch[aria-checked=true] .keys-switch-track{background:#6ee7b7;border-color:#6ee7b7}
:is(.dark, [data-theme='dark']) .keys-status-switch[aria-checked=true] .keys-switch-track>span{background:#1b1b19}
</style>
