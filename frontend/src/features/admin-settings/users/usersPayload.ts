import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { normalizeDefaultSubscriptionSettings, sanitizePlatformQuotasMap, appendAuthSourceDefaultsToUpdateRequest, type DefaultSubscriptionSetting, type AuthSourceDefaultsState } from '@/api/admin/settings'
import type { useAuthSourceDefaultsMeta } from './useAuthSourceDefaultsMeta'

function findDuplicateDefaultSubscription(
  subscriptions: DefaultSubscriptionSetting[],
): DefaultSubscriptionSetting | undefined {
  const seenGroupIDs = new Set<number>();

  return subscriptions.find((item) => {
    if (seenGroupIDs.has(item.group_id)) {
      return true;
    }
    seenGroupIDs.add(item.group_id);
    return false;
  });
}

export function usersPayload(form: SettingsForm, t: Translate, authSourceDefaults: AuthSourceDefaultsState, sources: ReturnType<typeof useAuthSourceDefaultsMeta>['value']): UpdateSettingsRequest {
  const normalizedDefaultSubscriptions = normalizeDefaultSubscriptionSettings(
    form.default_subscriptions,
  );
  const duplicateDefaultSubscription = findDuplicateDefaultSubscription(
    normalizedDefaultSubscriptions,
  );
  if (duplicateDefaultSubscription) {
    throw new InvalidSettings(t("admin.settings.defaults.defaultSubscriptionsDuplicate", {
        groupId: duplicateDefaultSubscription.group_id,
      }))
  }

  for (const authSource of sources) {
    authSourceDefaults[authSource.source].subscriptions =
      normalizeDefaultSubscriptionSettings(
        authSourceDefaults[authSource.source].subscriptions,
      );
    const duplicate = findDuplicateDefaultSubscription(
      authSourceDefaults[authSource.source].subscriptions,
    );
    if (duplicate) {
      throw new InvalidSettings(`${authSource.title}: ${t(
          "admin.settings.defaults.defaultSubscriptionsDuplicate",
          {
            groupId: duplicate.group_id,
          },
        )}`)
    }
  }
  const defaults: UpdateSettingsRequest = {}
  appendAuthSourceDefaultsToUpdateRequest(defaults, authSourceDefaults)
  return {
    default_subscriptions: normalizedDefaultSubscriptions,
    ...defaults,
    default_platform_quotas: sanitizePlatformQuotasMap(form.default_platform_quotas),
  }
}
