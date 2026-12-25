export const accountEditorLoaders = {
  create: () => import('@/components/account/CreateAccountModal.vue'),
  edit: () => import('@/components/account/EditAccountModal.vue'),
  bulk: () => import('@/components/account/BulkEditAccountModal.vue'),
  pools: () => import('@/components/admin/operations/UpstreamPools.vue')
}
