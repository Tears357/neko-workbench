import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchableSelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  searchPlaceholder?: string;
  formatOption?: (opt: string) => string;
  emptyOptionLabel?: string;
  currentMissingLabel?: string;
  className?: string;
  selectClassName?: string;
  selectStyle?: React.CSSProperties;
  compact?: boolean;
  showQuickHits?: boolean;
  minSearchThreshold?: number;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

function normSearchKey(s: string): string {
  return String(s || '').replace(/\\/g, '/').toLowerCase();
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  options,
  onChange,
  searchPlaceholder = '搜索（空格多关键词）...',
  formatOption,
  emptyOptionLabel,
  currentMissingLabel,
  className = '',
  selectClassName = 'select',
  selectStyle,
  compact = false,
  showQuickHits = false,
  minSearchThreshold = 12,
  title,
  ariaLabel,
  disabled = false
}) => {
  const [query, setQuery] = useState('');
  const showSearch = options.length >= minSearchThreshold;

  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const hay = normSearchKey(opt) + ' ' + (formatOption ? normSearchKey(formatOption(opt)) : '');
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [options, query, formatOption]);

  const hasCurrentInOptions = !value || options.includes(value);
  const hasCurrentInFiltered = !value || filtered.includes(value);
  const paddingY = compact ? 3 : 5;
  const fontSize = compact ? 11 : 11.5;

  return (
    <div
      className={`searchable-select-wrap ${compact ? 'compact' : ''} ${className}`}
      style={{ display: 'flex', flexDirection: 'column', gap: compact ? 4 : 5, minWidth: 0, width: '100%' }}
      onClick={(e) => e.stopPropagation()}
    >
      {showSearch && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <Search
              size={compact ? 11 : 12}
              style={{
                position: 'absolute',
                left: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-tertiary)',
                pointerEvents: 'none'
              }}
            />
            <input
              type="text"
              className="input"
              disabled={disabled}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              style={{
                width: '100%',
                padding: `${paddingY}px ${query ? 22 : 8}px ${paddingY}px ${compact ? 24 : 26}px`,
                fontSize,
                minWidth: 0
              }}
            />
            {query && (
              <button
                type="button"
                className="lora-search-clear-btn"
                title="清空搜索"
                onClick={() => setQuery('')}
              >
                <X size={compact ? 10 : 11} />
              </button>
            )}
          </div>
          {query.trim() && (
            <span
              className="pill pill-slate tabular"
              style={{ fontSize: 10, padding: '1px 6px', flexShrink: 0 }}
            >
              {filtered.length}/{options.length}
            </span>
          )}
        </div>
      )}

      {showQuickHits && query.trim() && filtered.length > 0 && (
        <div className="lora-quick-hits">
          {filtered.slice(0, 6).map((opt) => (
            <button
              key={opt}
              type="button"
              className={`chip-btn ${value === opt ? 'active' : ''}`}
              style={{ fontSize: 10.5, padding: '2px 7px' }}
              onClick={() => onChange(opt)}
              title={opt}
            >
              {formatOption ? formatOption(opt) : opt}
            </button>
          ))}
        </div>
      )}

      <select
        className={selectClassName}
        style={selectStyle}
        value={value}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
      >
        {emptyOptionLabel !== undefined && <option value="">{emptyOptionLabel}</option>}
        {value && !hasCurrentInFiltered && (
          <option value={value}>
            {!hasCurrentInOptions && currentMissingLabel
              ? currentMissingLabel
              : `${formatOption ? formatOption(value) : value} (当前)`}
          </option>
        )}
        {filtered.length === 0 && !value && emptyOptionLabel === undefined && (
          <option value="">无匹配项</option>
        )}
        {filtered.map((opt) => (
          <option key={opt} value={opt}>
            {formatOption ? formatOption(opt) : opt}
          </option>
        ))}
      </select>
    </div>
  );
};
