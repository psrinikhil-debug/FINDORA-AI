import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Download, MapPin, Sparkles } from 'lucide-react';
import {
  ITEM_CATEGORIES,
  type FoundReport,
  type InvestigationRecord,
  type LostReport,
  type OwnershipClaim,
  type RecoveryRecord,
} from '../types/findora.ts';
import { computeCampusAnalytics } from '../services/analyticsEngine.ts';
import { exportAnalyticsCsvFromServer, fetchAnalyticsInsights } from '../services/apiClient.ts';

interface CampusAnalyticsViewProps {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  claims: OwnershipClaim[];
  recoveries: RecoveryRecord[];
  investigations: InvestigationRecord[];
  includeDemo: boolean;
}

export const CampusAnalyticsView: React.FC<CampusAnalyticsViewProps> = ({
  lostReports,
  foundReports,
  claims,
  recoveries,
  investigations,
  includeDemo,
}) => {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [locationQuery, setLocationQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInsights, setAiInsights] = useState<{
    headline: string;
    observations: string[];
    operationalRecommendations: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      computeCampusAnalytics(lostReports, foundReports, claims, recoveries, investigations, {
        category: categoryFilter,
        locationQuery,
        dateFrom,
        dateTo,
        includeDemo,
      }),
    [lostReports, foundReports, claims, recoveries, investigations, categoryFilter, locationQuery, dateFrom, dateTo, includeDemo],
  );

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const csv = await exportAnalyticsCsvFromServer(summary);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'findora-campus-analytics.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const handleGenerateInsights = async () => {
    setAiBusy(true);
    setError(null);
    try {
      const { insights } = await fetchAnalyticsInsights(summary);
      setAiInsights(insights);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate Gemini analytics insights.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Campus Intelligence &amp; Analytics</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Aggregated metrics computed strictly from filtered database records. Exports exclude all personal information.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={aiBusy}
            onClick={handleGenerateInsights}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-cyan-300 hover:border-cyan-400/60 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiBusy ? 'Analyzing Stats...' : 'Generate Gemini Insights'}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Download Aggregated CSV'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="findora-panel rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label htmlFor="an-cat" className="text-xs text-slate-400">Category</label>
          <select
            id="an-cat"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
          >
            <option value="All">All Categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="an-loc" className="text-xs text-slate-400">Location Contains</label>
          <input
            id="an-loc"
            type="text"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            placeholder="e.g., Library, Union..."
            className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="an-from" className="text-xs text-slate-400">Date From</label>
          <input
            id="an-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="an-to" className="text-xs text-slate-400">Date To</label>
          <input
            id="an-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {aiInsights && (
        <div className="findora-panel rounded-xl p-5 space-y-3">
          <p className="text-xs font-semibold text-cyan-300">Gemini Aggregated Intelligence Brief</p>
          <h3 className="text-base font-semibold text-white">{aiInsights.headline}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <ul className="space-y-1.5 text-slate-300">
              {aiInsights.observations.map((o, i) => (
                <li key={i}>• {o}</li>
              ))}
            </ul>
            <ul className="space-y-1.5 text-slate-300">
              {aiInsights.operationalRecommendations.map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 6 Core Analytics Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          { label: 'Lost Reports', value: summary.totalLost, color: 'text-rose-400' },
          { label: 'Found Reports', value: summary.totalFound, color: 'text-cyan-400' },
          { label: 'Recovery Rate', value: `${summary.recoveryRatePct}%`, color: 'text-emerald-400' },
          {
            label: 'Avg Recovery Time',
            value: summary.avgRecoveryHours !== null ? `${summary.avgRecoveryHours}h` : 'N/A',
            color: 'text-amber-300',
          },
          { label: 'Pending Claims', value: summary.pendingClaims, color: 'text-sky-300' },
          { label: 'Active Cases', value: summary.activeInvestigations, color: 'text-slate-100' },
        ].map((item) => (
          <div key={item.label} className="findora-panel rounded-xl p-4 space-y-1.5">
            <p className="text-xs text-slate-400">{item.label}</p>
            <p className={`text-2xl font-bold font-mono-tabular ${item.color}`}>{item.value}</p>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Most Frequently Lost Categories</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.lostByCategory.slice(0, 7)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="category" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0b1226', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="count" name="Lost Reports" fill="#EF233C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Most Frequently Found Categories</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.foundByCategory.slice(0, 7)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="category" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0b1226', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="count" name="Found Reports" fill="#06B6D4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Reports by Day of Week</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.reportsByDay}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0b1226', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="lost" name="Lost" fill="#EF233C" radius={[3, 3, 0, 0]} />
                <Bar dataKey="found" name="Found" fill="#06B6D4" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Reports by Time of Day (3-Hour Blocks)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary.reportsByHour}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="hour" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0b1226', borderColor: '#334155', fontSize: 12 }} />
                <Area type="monotone" dataKey="count" name="Reports" stroke="#22D3EE" fill="#22D3EE" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Recovery Rates & Campus Hotspots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Category-Wise Recovery Rates</h3>
          {summary.categoryRecoveryRates.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No lost records match current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 px-3 font-medium text-right">Lost</th>
                    <th className="py-2 px-3 font-medium text-right">Recovered</th>
                    <th className="py-2 pl-3 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {summary.categoryRecoveryRates.map((row) => (
                    <tr key={row.category}>
                      <td className="py-2.5 pr-3 text-slate-200">{row.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">{row.totalLost}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-emerald-400">{row.recovered}</td>
                      <td className="py-2.5 pl-3 text-right font-mono-tabular text-cyan-300">{row.ratePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="findora-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-400" />
            Verified Coordinate Hotspots ({summary.hotspots.length})
          </h3>
          {summary.hotspots.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No coordinate-tagged reports in this filter window.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/70 text-xs">
              {summary.hotspots.slice(0, 8).map((spot) => (
                <li key={`${spot.locationName}-${spot.latitude}`} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-slate-100 font-medium truncate">{spot.locationName}</p>
                    <p className="font-mono-tabular text-[11px] text-slate-500">
                      {spot.latitude.toFixed(4)}, {spot.longitude.toFixed(4)}
                    </p>
                  </div>
                  <div className="font-mono-tabular text-right whitespace-nowrap shrink-0 space-x-2">
                    <span className="text-rose-400">{spot.lostCount} lost</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-cyan-400">{spot.foundCount} found</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-emerald-400">{spot.recoveredCount} rec</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
