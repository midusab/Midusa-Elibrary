import { useState, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  FiDollarSign,
  FiShoppingBag,
  FiActivity,
  FiUsers,
  FiMousePointer,
  FiTrendingUp,
  FiCalendar
} from 'react-icons/fi';
import { formatPrice } from '../../../utils/currency';

/**
 * Generates a smooth cubic Bezier SVG path through a series of (x, y) points
 */
function getSmoothSplinePath(points) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i > 0 ? points[i - 1] : points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i != points.length - 2 ? points[i + 2] : p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;

    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return path;
}

export default function DynamicTrendChart({
  dailyTrends = [],
  metric = 'totalWebsiteClicks',
  setMetric
}) {
  const [activeMetric, setActiveMetric] = useState(metric || 'totalWebsiteClicks');
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const containerRef = useRef(null);

  const selectedMetric = setMetric ? metric : activeMetric;
  const handleSelectMetric = (mId) => {
    if (setMetric) setMetric(mId);
    setActiveMetric(mId);
  };

  const metricConfigs = {
    totalWebsiteClicks: {
      label: 'Total Clicks',
      icon: FiMousePointer,
      color: '#F40009',
      gradientStart: '#F40009',
      gradientEnd: '#fb7185',
      badgeBg: 'bg-rose-50',
      badgeText: 'text-[#F40009]',
      format: (val) => `${val.toLocaleString()} clicks`,
      unit: 'clicks'
    },
    visits: {
      label: 'Site Visits',
      icon: FiActivity,
      color: '#6366f1',
      gradientStart: '#6366f1',
      gradientEnd: '#818cf8',
      badgeBg: 'bg-indigo-50',
      badgeText: 'text-indigo-600',
      format: (val) => `${val.toLocaleString()} visits`,
      unit: 'visits'
    },
    clicks: {
      label: 'Book Clicks',
      icon: FiMousePointer,
      color: '#8b5cf6',
      gradientStart: '#8b5cf6',
      gradientEnd: '#a78bfa',
      badgeBg: 'bg-purple-50',
      badgeText: 'text-purple-600',
      format: (val) => `${val.toLocaleString()} views`,
      unit: 'clicks'
    },
    revenue: {
      label: 'Revenue',
      icon: FiDollarSign,
      color: '#1E90FF',
      gradientStart: '#1E90FF',
      gradientEnd: '#60a5fa',
      badgeBg: 'bg-blue-50',
      badgeText: 'text-[#1E90FF]',
      format: (val) => formatPrice(val),
      unit: ''
    },
    sales: {
      label: 'Orders',
      icon: FiShoppingBag,
      color: '#10b981',
      gradientStart: '#10b981',
      gradientEnd: '#34d399',
      badgeBg: 'bg-emerald-50',
      badgeText: 'text-emerald-600',
      format: (val) => `${val} orders`,
      unit: 'orders'
    },
    newUsers: {
      label: 'Signups',
      icon: FiUsers,
      color: '#f59e0b',
      gradientStart: '#f59e0b',
      gradientEnd: '#fbbf24',
      badgeBg: 'bg-amber-50',
      badgeText: 'text-amber-600',
      format: (val) => `${val} readers`,
      unit: 'readers'
    }
  };

  const activeConfig = metricConfigs[selectedMetric] || metricConfigs.revenue;

  // Compute metrics stats
  const stats = useMemo(() => {
    if (!dailyTrends || dailyTrends.length === 0) {
      return { total: 0, avg: 0, peak: 0, peakLabel: 'N/A' };
    }
    const values = dailyTrends.map((d) => Number(d[selectedMetric]) || 0);
    const total = values.reduce((sum, v) => sum + v, 0);
    const avg = Math.round(total / values.length);
    let peak = 0;
    let peakIndex = 0;
    values.forEach((v, idx) => {
      if (v >= peak) {
        peak = v;
        peakIndex = idx;
      }
    });
    return {
      total,
      avg,
      peak,
      peakLabel: dailyTrends[peakIndex]?.label?.split(',')[0] || 'Peak'
    };
  }, [dailyTrends, selectedMetric]);

  // Compact SVG Spline coordinates
  const chartDimensions = { width: 820, height: 145, padX: 34, padY: 18 };
  const { width, height, padX, padY } = chartDimensions;

  const points = useMemo(() => {
    if (!dailyTrends || dailyTrends.length === 0) return [];
    const values = dailyTrends.map((d) => Number(d[selectedMetric]) || 0);
    const maxVal = Math.max(1, ...values);
    const count = dailyTrends.length;

    return dailyTrends.map((d, i) => {
      const val = Number(d[selectedMetric]) || 0;
      const x = padX + (i / (count - 1 || 1)) * (width - 2 * padX);
      const y = height - padY - (val / maxVal) * (height - 2 * padY);
      return { x, y, val, data: d, index: i };
    });
  }, [dailyTrends, selectedMetric, width, height, padX, padY]);

  const splinePath = useMemo(() => getSmoothSplinePath(points), [points]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    return `${splinePath} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;
  }, [splinePath, points, height, padY]);

  // Shared helper: convert a clientX pixel to the nearest data index
  const clientXToIndex = (clientX) => {
    if (!containerRef.current || points.length === 0) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const relX = clientX - rect.left;
    const svgX = (relX / rect.width) * width;
    let nearestIndex = 0;
    let minDistance = Infinity;
    points.forEach((pt, idx) => {
      const dist = Math.abs(pt.x - svgX);
      if (dist < minDistance) {
        minDistance = dist;
        nearestIndex = idx;
      }
    });
    return nearestIndex;
  };

  // Mouse hover interactive scrubber
  const handleMouseMove = (e) => {
    const idx = clientXToIndex(e.clientX);
    if (idx !== null) setHoveredIndex(idx);
  };

  const handleMouseLeave = () => setHoveredIndex(null);

  // Touch scrubber (mobile)
  const handleTouchStart = (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    const idx = clientXToIndex(touch.clientX);
    if (idx !== null) setHoveredIndex(idx);
  };

  const handleTouchMove = (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    const idx = clientXToIndex(touch.clientX);
    if (idx !== null) setHoveredIndex(idx);
  };

  const handleTouchEnd = () => setHoveredIndex(null);

  const activePoint = hoveredIndex !== null ? points[hoveredIndex] : points[points.length - 1];

  // Tooltip left position: responsive percentage without reading ref during render
  const tooltipLeftPercent = activePoint
    ? `${Math.min(Math.max((activePoint.x / width) * 100, 15), 85)}%`
    : '50%';

  return (
    <div className="bg-white border border-slate-200/90 rounded-lg p-4 space-y-3">
      {/* Compact Chart Control Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-1.5">
            <FiTrendingUp className="w-4 h-4 text-[#1E90FF]" />
            <span>{dailyTrends.length || 7}-Day Activity Trajectory</span>
          </h3>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            • Smooth curve timeline
          </span>
        </div>

        {/* Metric Selector Tabs */}
        <div className="flex items-center p-1 bg-slate-100 rounded-md text-xs font-semibold overflow-x-auto scrollbar-none min-w-0 max-w-full">
          {Object.entries(metricConfigs).map(([mKey, cfg]) => {
            const Icon = cfg.icon;
            const isSelected = selectedMetric === mKey;
            return (
              <button
                key={mKey}
                type="button"
                onClick={() => handleSelectMetric(mKey)}
                className={`flex items-center gap-1 px-2 py-1 rounded transition-colors cursor-pointer text-[11px] whitespace-nowrap ${
                  isSelected
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/70'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3 h-3 flex-shrink-0" style={{ color: isSelected ? cfg.color : undefined }} />
                <span>{cfg.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Inline Stats Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-3 py-2 bg-slate-50/80 rounded-md border border-slate-200/60 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Total:</span>
          <span className="font-bold text-slate-900">{activeConfig.format(stats.total)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Daily Avg:</span>
          <span className="font-bold text-slate-900">{activeConfig.format(stats.avg)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Peak ({stats.peakLabel}):</span>
          <span className="font-bold text-emerald-600">{activeConfig.format(stats.peak)}</span>
        </div>
        <div className="flex items-center gap-1.5 sm:ml-auto">
          <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Point:</span>
          <span className="font-bold text-[#1E90FF]">{activePoint ? activeConfig.format(activePoint.val) : '--'}</span>
        </div>
      </div>

      {/* Main Interactive Curve Display Area */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative w-full overflow-hidden select-none cursor-crosshair pt-1 touch-pan-y"
      >
        {/* Floating Tooltip Card */}
        {activePoint && hoveredIndex !== null && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute z-20 top-1 pointer-events-none bg-slate-900 text-white px-2.5 py-2 rounded-md border border-slate-800 text-[11px] min-w-[155px]"
            style={{ left: tooltipLeftPercent, transform: 'translateX(-50%)' }}
          >
            <div className="flex items-center gap-1.5 text-slate-400 text-[10px] mb-0.5">
              <FiCalendar className="w-3 h-3" />
              <span>{activePoint.data.label}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs font-bold">
              <span className="text-white">{activeConfig.label}:</span>
              <span style={{ color: activeConfig.color }}>
                {activeConfig.format(activePoint.val)}
              </span>
            </div>
          </motion.div>
        )}

        {/* Dynamic Curve SVG Canvas */}
        {points.length > 0 ? (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-36 sm:h-40 overflow-visible"
          >
            <defs>
              <linearGradient id="primaryAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={activeConfig.color} stopOpacity="0.24" />
                <stop offset="95%" stopColor={activeConfig.color} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid lines */}
            {[0, 0.33, 0.66, 1].map((pct, idx) => {
              const yPos = height - padY - pct * (height - 2 * padY);
              return (
                <line
                  key={idx}
                  x1={padX}
                  y1={yPos}
                  x2={width - padX}
                  y2={yPos}
                  stroke="#f1f5f9"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* Smooth Area Fill */}
            <path d={areaPath} fill="url(#primaryAreaGrad)" />

            {/* Smooth Spline Curve */}
            <path
              d={splinePath}
              fill="none"
              stroke={activeConfig.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Data Points */}
            {points.map((pt, idx) => {
              const isHovered = hoveredIndex === idx;
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5 : 3}
                  fill="#ffffff"
                  stroke={activeConfig.color}
                  strokeWidth={isHovered ? 2.5 : 1.75}
                  className="transition-all duration-150"
                />
              );
            })}

            {/* Vertical Hover Scrubber Line */}
            {activePoint && hoveredIndex !== null && (
              <line
                x1={activePoint.x}
                y1={padY}
                x2={activePoint.x}
                y2={height - padY}
                stroke={activeConfig.color}
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
            )}

            {/* X-Axis Labels */}
            {points.map((pt, idx) => {
              const step = points.length > 16 ? Math.ceil(points.length / 7) : points.length > 9 ? 2 : 1;
              const isHovered = hoveredIndex === idx;
              const showLabel = isHovered || idx === points.length - 1 || idx % step === 0;
              if (!showLabel) return null;

              const labelParts = pt.data.label ? pt.data.label.split(',') : ['Day', ''];
              const displayLabel = points.length > 9
                ? (labelParts[1] ? labelParts[1].trim() : labelParts[0])
                : labelParts[0];

              return (
                <text
                  key={`label-${idx}`}
                  x={pt.x}
                  y={height - 3}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isHovered ? '700' : '500'}
                  fill={isHovered ? activeConfig.color : '#64748b'}
                  className="transition-colors duration-150"
                >
                  {displayLabel}
                </text>
              );
            })}
          </svg>
        ) : (
          <div className="py-8 text-center text-xs text-slate-400">
            No daily telemetry events tracked yet.
          </div>
        )}
      </div>
    </div>
  );
}
