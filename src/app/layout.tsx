import type { Metadata } from 'next';
import { Montserrat } from 'next/font/google';
import { Toaster } from '../shared/ui/toaster.tsx';
import './globals.css';

// The company's font (the visual guide, D:/ui-guia): Montserrat, in the weights the scale uses (400, 500, 600).
const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-montserrat' });

export const metadata: Metadata = {
    title: 'INROCONTA · Contabilidad INROPRIN',
    description: 'Comprobantes SUNAT, detracciones, compras y legajo de INROPRIN.',
    icons: { icon: '/images/IconRoland.png' },
    robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" className={montserrat.variable}>
            <body>
                {children}
                <Toaster />
            </body>
        </html>
    );
}
