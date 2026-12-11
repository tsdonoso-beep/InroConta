// The sections of the menu, in order, each with its page in this app. The icons are the guide's
// (D:/ui-guia, /dev/inroconta): lucide-react at 18 px.
import type { ReactNode } from 'react';
import {
    Bot,
    Boxes,
    Building2,
    CircleDollarSign,
    FileSearch,
    FileWarning,
    FolderOpen,
    IdCard,
    Landmark,
    LayoutDashboard,
    Layers,
    Percent,
    Tag,
    Users,
} from 'lucide-react';

export interface Section {
    key: string;
    label: string;
    href: string;
    icon: ReactNode;
    /** Shown only to admins (the page checks it again on the server). */
    adminOnly?: boolean;
}

const SIZE = 18;

export const SECTION_GROUPS: { title: string; sections: Section[] }[] = [
    {
        title: 'Comprobantes SUNAT',
        sections: [
            { key: 'resumen', label: 'Resumen', href: '/', icon: <LayoutDashboard size={SIZE} /> },
            { key: 'impuestos', label: 'Impuestos', href: '/impuestos', icon: <Percent size={SIZE} /> },
            { key: 'detracciones', label: 'Detracciones', href: '/detracciones', icon: <Landmark size={SIZE} /> },
            { key: 'retenciones', label: 'Retenciones', href: '/retenciones', icon: <CircleDollarSign size={SIZE} /> },
            { key: 'factura', label: 'Buscar factura', href: '/factura', icon: <FileSearch size={SIZE} /> },
            { key: 'ruc', label: 'Consulta RUC', href: '/ruc', icon: <IdCard size={SIZE} /> },
            { key: 'precios', label: 'Precios', href: '/precios', icon: <Tag size={SIZE} /> },
            { key: 'proveedores', label: 'Proveedores', href: '/proveedores', icon: <Building2 size={SIZE} /> },
            { key: 'oc', label: 'OC y centros de costo', href: '/oc', icon: <Layers size={SIZE} /> },
        ],
    },
    {
        title: 'Compras y legajo',
        sections: [
            { key: 'legajo', label: 'Legajo por OC', href: '/legajo', icon: <FolderOpen size={SIZE} /> },
            { key: 'sinoc', label: 'Facturas sin OC', href: '/sin-oc', icon: <FileWarning size={SIZE} /> },
            { key: 'kardex', label: 'Kardex', href: '/kardex', icon: <Boxes size={SIZE} /> },
            { key: 'cambios', label: 'Cambios del robot', href: '/cambios', icon: <Bot size={SIZE} /> },
        ],
    },
    {
        title: 'Administración',
        sections: [{ key: 'usuarios', label: 'Usuarios', href: '/usuarios', adminOnly: true, icon: <Users size={SIZE} /> }],
    },
];
