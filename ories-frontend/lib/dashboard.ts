/** Shapes of the customizable dashboard: the saved layout and the data behind each chart widget. */

export type WidgetSize = 'narrow' | 'wide' | 'full';
export type ChartType = 'bar' | 'line' | 'donut' | 'table';

export interface LayoutEntry {
    key: string;
    visible: boolean;
    size: WidgetSize;
    chart: ChartType | null;
    year: number | null;
    campus_id: number | null;
}

export interface WidgetInfo {
    key: string;
    title: string;
    description: string;
    kind: 'panel' | 'chart';
    charts: ChartType[];
    year_filter: boolean;
    campus_filter: boolean;
}

export interface LayoutResponse {
    layout: LayoutEntry[];
    default: LayoutEntry[];
    customized: boolean;
    widgets: WidgetInfo[];
}

type Filters = Record<string, string | number>;

export interface ChartData {
    key: string;
    unit: string;
    /** The list a figure opens, or null when there is none for this user. */
    link: string | null;
    filters: Filters;
    series: { key: string; label: string; filters: Filters }[];
    rows: { key: string; label: string; values: Record<string, number>; filters: Filters; note?: string }[];
}

export const SIZE_LABELS: Record<WidgetSize, string> = { narrow: 'One third', wide: 'Two thirds', full: 'Full width' };
export const CHART_LABELS: Record<ChartType, string> = { bar: 'Bar chart', line: 'Line chart', donut: 'Donut chart', table: 'Table' };

/** Where a figure leads: the widget's list filtered by its own, the row's, and the series' filters. */
export function drillLink(data: ChartData, ...filters: (Filters | undefined)[]): string | null {
    if (!data.link) return null;
    const merged: Filters = Object.assign({}, data.filters, ...filters);
    // Record lists open within the user's area of responsibility, as the dashboard counts them
    const scope: Record<string, string> = data.link === '/projects' ? { scope: 'responsibility' } : {};
    const query = new URLSearchParams({ ...scope, ...Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, String(v)])) });
    return `${data.link}?${query}`;
}

// Stages keep the same colors in every chart; other series take the palette in order
const STAGE_COLORS: Record<string, string> = {
    proposal: 'var(--chart-2)',
    ongoing: 'var(--chart-1)',
    completed: 'var(--chart-3)',
    terminated: 'var(--chart-5)',
};
const PALETTE = ['var(--chart-3)', 'var(--chart-1)', 'var(--chart-2)', 'var(--chart-5)', 'var(--chart-4)'];

export const colorFor = (key: string, index: number) => STAGE_COLORS[key] ?? PALETTE[index % PALETTE.length];
