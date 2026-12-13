'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export interface Series {
    key: string;
    label: string;
    color: string;
}

export interface BarGroup {
    label: string;
    values: Record<string, number>;
    /** Where each bar leads, by series key; the records behind the figure. */
    href: (seriesKey: string) => string;
}

// A round axis maximum that divides into four even ticks: 4, 8, 12, 20, 40, 100…
const niceMax = (value: number) => {
    if (value <= 4) return 4;
    const step = Math.pow(10, Math.floor(Math.log10(value)));
    for (const m of [1.2, 2, 4, 6, 8, 10]) if (m * step >= value) return m * step;
    return 10 * step;
};

/**
 * Grouped bar chart with rounded bars, as on the dashboard's "Records by campus". Every bar opens the
 * records it counts.
 */
export function GroupedBarChart({ groups, series, height = 220 }: { groups: BarGroup[]; series: Series[]; height?: number }) {
    const router = useRouter();
    const [hover, setHover] = useState<string | null>(null);
    const width = 720;
    const pad = { top: 12, right: 8, bottom: 30, left: 30 };
    const plotH = height - pad.top - pad.bottom;
    const plotW = width - pad.left - pad.right;
    const max = niceMax(Math.max(1, ...groups.flatMap((g) => series.map((s) => g.values[s.key] ?? 0))));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t));
    const groupW = plotW / Math.max(1, groups.length);
    const barW = Math.min(12, (groupW * 0.6) / series.length);
    const gap = Math.min(10, barW * 0.8);

    return (
        <div className="relative">
            <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Bar chart">
                {ticks.map((t) => {
                    const y = pad.top + plotH - (t / max) * plotH;
                    return (
                        <g key={t}>
                            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" strokeDasharray="2 4" />
                            <text x={pad.left - 8} y={y + 3} textAnchor="end" className="chart-axis">{t}</text>
                        </g>
                    );
                })}
                {groups.map((g, gi) => {
                    const total = series.length * barW + (series.length - 1) * gap;
                    const x0 = pad.left + gi * groupW + (groupW - total) / 2;
                    return (
                        <g key={g.label}>
                            {series.map((s, si) => {
                                const v = g.values[s.key] ?? 0;
                                const h = Math.max(v > 0 ? 4 : 0, (v / max) * plotH);
                                const x = x0 + si * (barW + gap);
                                const id = `${g.label}|${s.key}`;
                                return (
                                    <g key={s.key} className="chart-hit" onClick={() => router.push(g.href(s.key))}
                                        onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(null)}>
                                        {/* Wider invisible target so thin bars are easy to click */}
                                        <rect x={x - gap / 2} y={pad.top} width={barW + gap} height={plotH} fill="transparent" />
                                        {h > 0 && <rect x={x} y={pad.top + plotH - h} width={barW} height={h} rx={barW / 2} fill={s.color} />}
                                        <title>{`${g.label} · ${s.label}: ${v}`}</title>
                                        {hover === id && (
                                            <text x={x + barW / 2} y={pad.top + plotH - h - 6} textAnchor="middle" className="chart-axis" style={{ fontWeight: 600 }}>{v}</text>
                                        )}
                                    </g>
                                );
                            })}
                            <text x={pad.left + gi * groupW + groupW / 2} y={height - 8} textAnchor="middle" className="chart-label">{g.label}</text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}

export function Legend({ series }: { series: Series[] }) {
    return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {series.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-gray-500">
                    <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}
                </span>
            ))}
        </span>
    );
}

export interface Slice {
    key: string;
    label: string;
    value: number;
    color: string;
    href: string;
}

/** Donut chart with a two-column legend of counts, as on the dashboard's "Status overview". */
export function DonutChart({ slices, size = 170 }: { slices: Slice[]; size?: number }) {
    const router = useRouter();
    const total = slices.reduce((sum, s) => sum + s.value, 0);
    const r = 60;
    const stroke = 22;
    const c = 2 * Math.PI * r;
    const gapLen = total > 0 && slices.filter((s) => s.value > 0).length > 1 ? 3 : 0;
    let offset = 0;

    return (
        <div>
            <div className="flex justify-center">
                <svg viewBox="0 0 160 160" width={size} height={size} role="img" aria-label="Donut chart">
                    <circle cx="80" cy="80" r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
                    {total > 0 && slices.map((s) => {
                        if (s.value === 0) return null;
                        const len = (s.value / total) * c;
                        const dash = `${Math.max(0, len - gapLen)} ${c - Math.max(0, len - gapLen)}`;
                        const el = (
                            <circle key={s.key} cx="80" cy="80" r={r} fill="none" stroke={s.color} strokeWidth={stroke}
                                strokeDasharray={dash} strokeDashoffset={-offset} transform="rotate(-90 80 80)"
                                className="chart-hit" onClick={() => router.push(s.href)}>
                                <title>{`${s.label}: ${s.value}`}</title>
                            </circle>
                        );
                        offset += len;
                        return el;
                    })}
                    <text x="80" y="78" textAnchor="middle" className="chart-label" style={{ fontSize: 22, fontWeight: 600, fill: 'var(--ink)' }}>{total}</text>
                    <text x="80" y="95" textAnchor="middle" className="chart-axis">TOTAL</text>
                </svg>
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2">
                {slices.map((s) => (
                    <li key={s.key}>
                        <button onClick={() => router.push(s.href)} className="flex w-full items-center justify-between gap-2 text-left text-xs text-gray-600 hover:text-gray-900">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}</span>
                            <span className="font-mono text-[11px] font-medium text-gray-900">{s.value}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}
