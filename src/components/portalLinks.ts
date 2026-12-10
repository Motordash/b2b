import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
  HomeIcon,
  CubeIcon,
  Squares2X2Icon,
  ClipboardDocumentListIcon,
  Cog6ToothIcon,
  UserCircleIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';

export function usePortalLinks() {
  const { t } = useI18n();
  const route = useRoute();
  const auth = useAuthStore();

  return computed(() =>
    [
      { key: 'home', to: '/', icon: HomeIcon },
      { key: 'products', to: '/products', icon: CubeIcon },
      { key: 'categories', to: '/categories', icon: Squares2X2Icon },
      { key: 'orders', to: '/orders', icon: ClipboardDocumentListIcon },
      { key: 'profile', to: '/profile', icon: UserCircleIcon },
      ...(auth.isAdmin ? [{ key: 'admin', to: '/admin', icon: Cog6ToothIcon }] : []),
    ].map((link) => ({
      ...link,
      title: t('navigation.' + link.key),
      active:
        route.path === link.to || (link.key === 'products' && route.path.startsWith('/products/')),
    }))
  );
}
