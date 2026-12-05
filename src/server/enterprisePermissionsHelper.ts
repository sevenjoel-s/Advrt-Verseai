import { AdminPermission } from './adminAuth.ts';

export const ADMIN_PERMISSIONS_LIST: Array<{ key: AdminPermission; label: string }> = [
  { key: 'overview:read', label: 'View Dashboard Overview & Analytics' },
  { key: 'users:manage', label: 'Manage Users, Credits & Suspensions' },
  { key: 'projects:manage', label: 'Manage Video Jobs & Campaigns' },
  { key: 'ai:manage', label: 'Configure AI Engine Models & Limits' },
  { key: 'billing:manage', label: 'Manage Subscriptions & Refunds' },
  { key: 'credits:manage', label: 'Adjust Credits & Coupons' },
  { key: 'ads:manage', label: 'Manage Ad Placements, Campaigns & AdSense' },
  { key: 'seo:manage', label: 'Inspect SEO Projects & Usage' },
  { key: 'email:manage', label: 'Manage SMTP, Templates & Email Campaigns' },
  { key: 'downloads:manage', label: 'Upload & Publish App Releases' },
  { key: 'support:manage', label: 'Manage Support Tickets & Announcements' },
  { key: 'roles:manage', label: 'Manage Admin Roles & Permissions' },
  { key: 'settings:manage', label: 'Modify Platform System Settings' },
  { key: 'reports:export', label: 'Export CSV & PDF Reports' },
  { key: 'audit:read', label: 'Inspect Immutable Security Audit Logs' },
];

export const ADMIN_PERMISSIONS_CHECKLIST_Placeholder = ADMIN_PERMISSIONS_LIST.length;
