'use client';

import { useMemo } from 'react';
import ReactEChartsCore from 'echarts-for-react/lib/core';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
import { resolveCssColor, resolveTokensDeep } from './resolve-css-color.ts';
import type { ChartOption } from './chart-option.ts';

/**
 * SOLO SE REGISTRA LO QUE DIBUJAMOS: barras, líneas, la cuadrícula, el tooltip, la leyenda, la línea marcada, el zoom y
 * `LabelLayout` (sin él, `labelLayout: { hideOverlap: true }` no hace nada y las cifras se enciman).
 * Todo ECharts pesa ~1 MB; esto es una fracción, y un tipo nuevo de gráfico es una línea aquí.
 *
 * EL RENDERIZADOR SVG Y NO EL DE CANVAS, y no es gusto: un PDF o una exportación toma los gráficos del DOM como `<svg>`,
 * así que uno de canvas dejaría el documento sin él.
 */
echarts.use([
    BarChart,
    LineChart,
    DataZoomComponent,
    GridComponent,
    LegendComponent,
    MarkAreaComponent,
    MarkLineComponent,
    TooltipComponent,
    LabelLayout,
    SVGRenderer,
]);

export interface EChartProps {
    option: ChartOption;
    /** Alto CSS (en `rem`): ECharts necesita una caja con tamaño antes de dibujar. */
    height: string;
    /** Lo que dice el gráfico, para un lector de pantalla: un gráfico SVG es una imagen para él. */
    label: string;
    /** Los eventos de ECharts (`click` en una barra…). En INROCONTA: el clic en un mes que filtra la pantalla; falta traerlo a la guía. */
    onEvents?: Record<string, (params: { dataIndex?: number; name?: string }) => void>;
}

export default function EChartCore({ option, height, label, onEvents }: EChartProps) {
    // Los tokens pasan a colores planos aquí, de lo que la página calcula ahora (ver `resolve-css-color`). La fuente del
    // cuerpo también entra: ECharts dibujaría su propia sans-serif si no.
    const resolved = useMemo(() => {
        const withTokens = resolveTokensDeep(option, resolveCssColor);
        return { ...withTokens, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily, ...(withTokens.textStyle as object | undefined) } };
    }, [option]);

    return (
        <div role="img" aria-label={label}>
            <ReactEChartsCore echarts={echarts} option={resolved} notMerge opts={{ renderer: 'svg' }} style={{ height, width: '100%' }} onEvents={onEvents} />
        </div>
    );
}
