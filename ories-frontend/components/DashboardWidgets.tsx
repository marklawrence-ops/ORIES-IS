'use client';

import Link from 'next/link';
import { type DragEvent, type ReactNode } from 'react';
import { useApi, useLookups } from '@/lib/hooks';
import { CHART_LABELS, colorFor, drillLink, SIZE_LABELS, type ChartData, type ChartType, type LayoutEntry, type WidgetInfo, type WidgetSize } from '@/lib/dashboard';
import { DonutChart, GroupedBarChart, Legend, LineChart, type Series } from './Charts';
import { Card, Loading } from './ui';

// The small label above each chart's title
const EYEBROWS: Record<string, string> = {
    campus: 'Campus activity',
    stage: 'Record health',
    college: 'College activity',
    outcomes: 'Research outcomes',
    indexing: 'Publication quality',
    turnaround: 'Verification speed',
    certificates: 'Certificates',
    trend: 'Five-year trend',
};

const HINTS: Record<ChartType, string> = {
    bar: 'Click a bar to open its records.',
    line: 'Click a point to open its records.',
    donut: 'Click a slice to open its records.',
    table: 'Click a figure to open its records.',
};

export const SIZE_CLASSES: Record<WidgetSize, string> = { narrow: 'lg:col-span-1', wide: 'lg:col-span-2', full: 'lg:col-span-3' };

/** A chart widget: loads its data with the entry's year and campus, and draws it as the entry's chart type. */
export function ChartWidget({ entry, info }: { entry: LayoutEntry; info: WidgetInfo }) {
    const lookups = useLookups();
    const { data, error, loading } = useApi<ChartData>(`/dashboard/widgets/${entry.key}`, { year: entry.year ?? undefined, campus_id: entry.campus_id ?? undefined });
    const chart = entry.chart ?? info.charts[0] ?? 'bar';
    const campus = lookups?.campuses.find((c) => c.id === entry.campus_id)?.name.replace(/ Campus$/, '');
    const eyebrow = [EYEBROWS[entry.key] ?? info.title, entry.year, campus].filter(Boolean).join(' · ');
    const series = (data?.series ?? []).map((s, i) => ({ ...s, color: colorFor(s.key, i) }));

    return (
        <Card eyebrow={eyebrow} title={info.title} className="h-full"
            actions={data && series.length > 1 && (chart === 'bar' || chart === 'line') ? <Legend series={series} /> : undefined}>
            {loading && !data ? <Loading /> : error ? <p className="py-8 text-center text-sm text-red-600">{error}</p> : data && (
                <>
                    <DataChart data={data} chart={chart} series={series} />
                    {data.link && <p className="mt-2 text-[11px] text-gray-400">{HINTS[chart]}</p>}
                </>
            )}
        </Card>
    );
}

/** Draws one widget's rows and series as bars, lines, a donut of row totals, or a table. */
export function DataChart({ data, chart, series }: { data: ChartData; chart: ChartType; series: (Series & { filters: ChartData['filters'] })[] }) {
    const total = data.rows.reduce((sum, r) => sum + series.reduce((s, x) => s + (r.values[x.key] ?? 0), 0), 0);
    if (total === 0) return <p className="py-10 text-center text-sm text-gray-500">No {data.unit} to show yet.</p>;

    const href = (row: ChartData['rows'][number], seriesKey?: string) => drillLink(data, row.filters, series.find((s) => s.key === seriesKey)?.filters);

    if (chart === 'donut') {
        return (
            <DonutChart slices={data.rows.map((r, i) => ({
                key: r.key,
                label: r.label,
                value: series.reduce((s, x) => s + (r.values[x.key] ?? 0), 0),
                color: colorFor(r.key, i),
                href: href(r),
            }))} />
        );
    }

    if (chart === 'line') {
        return <LineChart series={series} rows={data.rows.map((r) => ({ label: r.label, values: r.values, href: (k) => href(r, k) }))} />;
    }

    if (chart === 'table') {
        const notes = data.rows.some((r) => r.note);
        return (
            <div className="overflow-x-auto">
                <table className="monitor-table min-w-full text-sm">
                    <thead>
                        <tr>
                            <th />
                            {series.map((s) => <th key={s.key} className="!text-right">{s.label}</th>)}
                            {series.length > 1 && <th className="!text-right">Total</th>}
                            {notes && <th />}
                        </tr>
                    </thead>
                    <tbody>
                        {data.rows.map((r) => (
                            <tr key={r.key}>
                                <td className="font-medium text-gray-900">{r.label}</td>
                                {series.map((s) => <td key={s.key} className="text-right font-mono"><Figure value={r.values[s.key] ?? 0} href={href(r, s.key)} /></td>)}
                                {series.length > 1 && (
                                    <td className="text-right font-mono font-semibold">
                                        <Figure value={series.reduce((sum, s) => sum + (r.values[s.key] ?? 0), 0)} href={href(r)} />
                                    </td>
                                )}
                                {notes && <td className="text-right text-xs text-gray-500">{r.note}</td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }

    return <GroupedBarChart series={series} groups={data.rows.map((r) => ({ label: r.label, values: r.values, href: (k) => href(r, k) }))} />;
}

function Figure({ value, href }: { value: number; href: string | null }) {
    return href && value > 0 ? <Link href={href} className="text-gray-900 hover:text-brand-700 hover:underline">{value}</Link> : <span className="text-gray-500">{value}</span>;
}

/**
 * A widget on the dashboard. While the layout is being edited it can be dragged, moved with the arrows, resized,
 * switched to another chart type, narrowed to a year or campus, or hidden.
 */
export function WidgetFrame({ entry, info, editing, index, count, onChange, onMove, onDrop, children }: {
    entry: LayoutEntry;
    info: WidgetInfo;
    editing: boolean;
    index: number;
    count: number;
    onChange: (entry: LayoutEntry) => void;
    onMove: (from: number, to: number) => void;
    onDrop: (from: number, to: number) => void;
    children: ReactNode;
}) {
    const lookups = useLookups();
    const year = new Date().getFullYear();

    if (!editing) return <div className={`col-span-1 ${SIZE_CLASSES[entry.size]}`}>{children}</div>;

    const drag = {
        draggable: true,
        onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/plain', String(index)); e.dataTransfer.effectAllowed = 'move'; },
        onDragOver: (e: DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; },
        onDrop: (e: DragEvent) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (!Number.isNaN(from)) onDrop(from, index); },
    };

    return (
        <div className={`widget-editing col-span-1 ${SIZE_CLASSES[entry.size]}`} {...drag}>
            <div className="widget-toolbar mb-2 flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="cursor-grab select-none text-gray-400" title="Drag to move" aria-hidden>⠿</span>
                <span className="mr-auto text-xs font-semibold text-gray-900">{info.title}</span>
                <button type="button" className="widget-tool" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${info.title} earlier`}>↑</button>
                <button type="button" className="widget-tool" onClick={() => onMove(index, index + 1)} disabled={index === count - 1} aria-label={`Move ${info.title} later`}>↓</button>
                <select className="widget-select" value={entry.size} onChange={(e) => onChange({ ...entry, size: e.target.value as WidgetSize })} aria-label={`${info.title} width`}>
                    {Object.entries(SIZE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                {info.charts.length > 1 && (
                    <select className="widget-select" value={entry.chart ?? info.charts[0]} onChange={(e) => onChange({ ...entry, chart: e.target.value as ChartType })} aria-label={`${info.title} chart type`}>
                        {info.charts.map((c) => <option key={c} value={c}>{CHART_LABELS[c]}</option>)}
                    </select>
                )}
                {info.year_filter && (
                    <select className="widget-select" value={entry.year ?? ''} onChange={(e) => onChange({ ...entry, year: e.target.value ? Number(e.target.value) : null })} aria-label={`${info.title} year`}>
                        <option value="">All years</option>
                        {[0, 1, 2, 3, 4].map((n) => <option key={n} value={year - n}>{year - n}</option>)}
                    </select>
                )}
                {info.campus_filter && (
                    <select className="widget-select" value={entry.campus_id ?? ''} onChange={(e) => onChange({ ...entry, campus_id: e.target.value ? Number(e.target.value) : null })} aria-label={`${info.title} campus`}>
                        <option value="">All campuses</option>
                        {lookups?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name.replace(/ Campus$/, '')}</option>)}
                    </select>
                )}
                <button type="button" className="widget-tool !px-2.5" onClick={() => onChange({ ...entry, visible: false })}>Hide</button>
            </div>
            <div className="pointer-events-none select-none">{children}</div>
        </div>
    );
}
