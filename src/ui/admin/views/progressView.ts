import { BUILTIN_PROGRESS_ENTRIES, COST_LEDGER_SUMMARY } from '../../../data/progressHistory';
import { BLUEPRINT_LIMITS, type ProgressLogRecord } from '../../../types/studio';
import { escapeHtml } from '../../../utils/domUtils';
import { CATEGORY_LABELS, STATUS_LABELS } from '../constants';
import type { AdminViewContext } from '../types';

export function renderProgressView(ctx: AdminViewContext): string {
  const {
    stats,
    currentUser,
    userLogs,
    progressFilter,
    progressSearch,
    progressComposerOpen
  } = ctx;

  const merged: ProgressLogRecord[] = [...userLogs, ...BUILTIN_PROGRESS_ENTRIES];
  const completedCount = merged.filter((m) => m.status === 'completed').length;
  const filtered = merged.filter((entry) => {
    if (progressFilter !== 'all' && entry.status !== progressFilter) return false;
    if (progressSearch.trim()) {
      const q = progressSearch.trim().toLowerCase();
      const hay = `${entry.gateCode} ${entry.title} ${entry.category} ${entry.metricLabel} ${entry.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const spentPct = (
    (COST_LEDGER_SUMMARY.googleCloudSpentUsd / COST_LEDGER_SUMMARY.googleCloudPoolUsd) *
    100
  ).toFixed(2);
  const remainingUsd = (
    COST_LEDGER_SUMMARY.googleCloudPoolUsd - COST_LEDGER_SUMMARY.googleCloudSpentUsd
  ).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  return `
    <div class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-label">Google Cloud API Credits</div>
        <div class="kpi-value">$${COST_LEDGER_SUMMARY.googleCloudSpentUsd.toFixed(2)} <span class="kpi-sub">/ $15,000</span></div>
        <div class="kpi-foot">$${remainingUsd} remaining (${spentPct}% used)</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Peak Visual QC</div>
        <div class="kpi-value">9.55 <span class="kpi-sub">/ 10</span></div>
        <div class="kpi-foot">AAA Stage PBR + 3D Coaster + Hero Fans</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Engine Baseline</div>
        <div class="kpi-value">${stats.fps} <span class="kpi-sub">FPS live</span></div>
        <div class="kpi-foot">${escapeHtml(COST_LEDGER_SUMMARY.baselinePerformance)}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Milestones Tracked</div>
        <div class="kpi-value">${completedCount} <span class="kpi-sub">/ ${merged.length} done</span></div>
        <div class="kpi-foot">${escapeHtml(COST_LEDGER_SUMMARY.localComputeEstimateLabel)}</div>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div class="filter-bar">
          ${(
            [
              ['all', 'All'],
              ['completed', 'Completed'],
              ['in-progress', 'In Progress'],
              ['planned', 'Planned']
            ] as const
          )
            .map(
              ([key, label]) =>
                `<button type="button" class="filter-tab ${progressFilter === key ? 'is-active' : ''}" data-progress-filter="${key}">${label}</button>`
            )
            .join('')}
        </div>
        <div class="panel-toolbar">
          <input type="search" class="studio-input studio-search" id="progress-search-input" value="${escapeHtml(progressSearch)}" placeholder="Filter gates, notes, metrics..." />
          <button type="button" class="studio-btn studio-btn-primary" id="toggle-log-composer-btn">${progressComposerOpen ? 'Close Form' : 'Log Milestone'}</button>
        </div>
      </div>

      ${
        progressComposerOpen
          ? `
        <form class="composer-box" id="progress-log-form">
          <div class="field-row-3">
            <label class="field-label">
              <span>Gate / Tag Code</span>
              <input type="text" class="studio-input" name="gateCode" maxlength="${BLUEPRINT_LIMITS.GATE_CODE_MAX}" placeholder="e.g. MIX-01 or M2.1" required />
            </label>
            <label class="field-label">
              <span>Category</span>
              <select class="studio-select" name="category">
                <option value="stage">Stage</option>
                <option value="engine">Engine</option>
                <option value="audio">Audio</option>
                <option value="recording">Recording</option>
                <option value="mix-practice">Mix Practice</option>
              </select>
            </label>
            <label class="field-label">
              <span>Status</span>
              <select class="studio-select" name="status">
                <option value="in-progress">In Progress</option>
                <option value="planned">Planned</option>
                <option value="completed">Completed</option>
              </select>
            </label>
          </div>
          <div class="field-row-2">
            <label class="field-label">
              <span>Milestone Title</span>
              <input type="text" class="studio-input" name="title" maxlength="${BLUEPRINT_LIMITS.PROGRESS_TITLE_MAX}" placeholder="e.g. Recorded Story Set 01 rough mix + transition cues" required />
            </label>
            <label class="field-label">
              <span>Metric / Verification Target</span>
              <input type="text" class="studio-input" name="metricLabel" maxlength="${BLUEPRINT_LIMITS.PROGRESS_METRIC_MAX}" placeholder="e.g. 12m clean · 60 FPS" />
            </label>
          </div>
          <label class="field-label">
            <span>Notes</span>
            <textarea class="studio-textarea" name="notes" rows="2" maxlength="${BLUEPRINT_LIMITS.PROGRESS_NOTES_MAX}" placeholder="Key learnings, next steps, or visual checks..."></textarea>
          </label>
          <div class="composer-actions">
            <button type="submit" class="studio-btn studio-btn-primary">Save Entry (${currentUser ? 'Firestore' : 'Local Guest'})</button>
          </div>
        </form>
      `
          : ''
      }

      <div class="studio-table-wrap">
        <table class="studio-table">
          <thead>
            <tr>
              <th>Gate</th>
              <th>Milestone & Notes</th>
              <th>Category</th>
              <th>Status</th>
              <th>Metric</th>
              <th>API Cost</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="7" class="table-empty">No progress entries match this filter.</td></tr>`
                : filtered
                    .map((entry) => {
                      const statusClass = `status-text-${entry.status}`;
                      const actionHtml = entry.isBuiltIn
                        ? `<span class="table-muted">${escapeHtml(entry.timestampLabel || 'Core')}</span>`
                        : `
                          <div class="row-action-btns">
                            <button type="button" class="studio-btn studio-btn-xs" data-cycle-log-status="${escapeHtml(entry.id)}" data-current-status="${entry.status}">Advance</button>
                            <button type="button" class="studio-btn studio-btn-xs studio-btn-danger" data-delete-log="${escapeHtml(entry.id)}">Remove</button>
                          </div>
                        `;
                      return `
                        <tr>
                          <td class="mono-cell">${escapeHtml(entry.gateCode)}</td>
                          <td>
                            <div class="table-title">${escapeHtml(entry.title)}</div>
                            ${entry.notes ? `<div class="table-note">${escapeHtml(entry.notes)}</div>` : ''}
                          </td>
                          <td class="mono-cell">${escapeHtml(CATEGORY_LABELS[entry.category] ?? entry.category)}</td>
                          <td><span class="status-text ${statusClass}">${escapeHtml(STATUS_LABELS[entry.status] ?? entry.status)}</span></td>
                          <td class="mono-cell">${escapeHtml(entry.metricLabel || '—')}</td>
                          <td class="mono-cell">${escapeHtml(entry.apiCostLabel || '$0.00')}</td>
                          <td>${actionHtml}</td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}
