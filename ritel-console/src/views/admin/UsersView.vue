<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AppLayout from '@/components/layout/AppLayout.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import Icon from '@/components/icons/Icon.vue'
import UserDirectory from '@/features/admin-users/UserDirectory.vue'
import { useUserColumns } from '@/features/admin-users/useUserColumns'

const { t } = useI18n()
const auth = useAuthStore()
const table = useUserColumns()
const directory = ref<InstanceType<typeof UserDirectory>>()
</script>

<template>
  <AppLayout>
    <template v-if="auth.isAdmin" #actions>
      <ColumnSettings :columns="table.orderedColumns.value" :hidden-columns="table.hiddenColumns" :required-columns="table.required"
        @toggle="table.toggleColumn" @reorder="table.setColumnOrder" @reset="table.resetColumns" />
      <button type="button" class="btn btn-primary" @click="directory?.create()">
        <Icon name="plus" size="sm" />{{ t('admin.users.createUser') }}
      </button>
    </template>
    <UserDirectory v-if="auth.isAdmin" ref="directory" :key="auth.user?.id" :table="table" />
    <p v-else role="alert">{{ t('errors.forbidden') }}</p>
  </AppLayout>
</template>
