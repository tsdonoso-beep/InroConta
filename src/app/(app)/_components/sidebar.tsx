'use client';

// The side menu: the guide's (shared/ui/sidebar.tsx, as D:/ui-guia /dev/inroconta draws it) with
// this app's sections, the counts of what needs attention, and the SUNAT filters carried from one
// section to the next. Who is in goes in the page's top right corner (UserMenu).
import { usePathname } from 'next/navigation';
import { Sidebar as GuideSidebar, type SidebarGroup } from '../../../shared/ui/sidebar.tsx';
import { filterQuery, useFilterState } from '../_comprobantes/filter-store.ts';
import { useMenuBadges } from './menu-badges.ts';
import { SECTION_GROUPS } from './sections.tsx';

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
    const pathname = usePathname();
    // The store gives the defaults on the server and in the first render, so the links match what
    // the server drew.
    const query = filterQuery(useFilterState());
    const badges = useMenuBadges();
    const groups: SidebarGroup[] = SECTION_GROUPS.map((g) => ({
        title: g.title,
        items: g.sections
            .filter((s) => isAdmin || !s.adminOnly)
            .map((s) => ({ key: s.key, label: s.label, href: query ? `${s.href}?${query}` : s.href, icon: s.icon, badge: badges[s.key] })),
    })).filter((g) => g.items.length);
    const active = SECTION_GROUPS.flatMap((g) => g.sections).find((s) => s.href === pathname)?.key ?? '';
    return <GuideSidebar marca={{ nombre: 'Inroconta', detalle: 'Contabilidad y legajo' }} grupos={groups} activo={active} clave="inroconta.menu.collapsed" />;
}
