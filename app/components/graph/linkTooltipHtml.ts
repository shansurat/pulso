import {
  MATCH_FORMAT_LABELS,
  escapeHtml,
  formatSeparators,
  formatViews,
} from '../../utils/helpers';
import type { GraphLink } from '../../types/graph';

function getEndpointLabel(endpoint: GraphLink['source']): string {
  if (!endpoint) return '';
  if (typeof endpoint === 'object') {
    return String(endpoint.name ?? endpoint.id ?? '');
  }
  return String(endpoint);
}

export function formatLinkTooltipHtml(link: GraphLink): string {
  const sourceName = getEndpointLabel(link.source);
  const targetName = getEndpointLabel(link.target);

  if (link.type === 'MEMBER_OF') {
    return `
      <div style="
        background: rgba(13, 13, 13, 0.95);
        border: 1px solid #262626;
        padding: 8px 12px;
        color: #e5e5e5;
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-size: 12px;
        border-radius: 0px;
      ">
        <div style="font-weight: 600; color: #ffffff;">
          ${formatSeparators(sourceName)} <span style="color: #737373; font-weight: 300; margin: 0 4px;">/</span> ${formatSeparators(targetName)}
        </div>
        <div style="font-size: 9px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.05em; color: #0ea5e9; font-weight: 700;">
          Member Of Team
        </div>
      </div>
    `;
  }

  const battleName = link.battle_name || `${sourceName} vs ${targetName}`;
  const formattedName = formatSeparators(battleName);

  const details: string[] = [];
  if (Array.isArray(link.leagues) && link.leagues.length > 0) {
    details.push(escapeHtml(link.leagues.join(' × ')));
  }
  if (link.event_name) details.push(escapeHtml(link.event_name));
  if (link.year) details.push(escapeHtml(String(link.year)));
  if (link.match_format) {
    details.push(escapeHtml(MATCH_FORMAT_LABELS[link.match_format] || link.match_format));
  }

  const viewsText = link.view_count != null ? `${escapeHtml(formatViews(link.view_count))} views` : '';
  const groupColor = link.type === 'BATTLED' ? '#a3a3a3' : '#b59210';
  const typeLabel =
    link.type === 'DEFEATED'
      ? 'Battle (Defeat)'
      : link.type === 'BATTLED'
        ? 'Battle (Draw/Promo)'
        : 'Battle';

  return `
    <div style="
      background: rgba(13, 13, 13, 0.95);
      border: 1px solid #262626;
      padding: 8px 12px;
      color: #e5e5e5;
      font-family: ui-sans-serif, system-ui, sans-serif;
      font-size: 12px;
      border-radius: 0px;
    ">
      <div style="font-weight: 600; color: #ffffff;">${formattedName}</div>
      <div style="font-size: 9px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.05em; color: ${groupColor}; font-weight: 700;">
        ${typeLabel}
      </div>
      ${details.length > 0 ? `<div style="font-size: 10px; color: #a3a3a3; margin-top: 2px;">${details.join(' • ')}</div>` : ''}
      ${viewsText ? `<div style="font-size: 10px; color: #737373; margin-top: 2px;">${viewsText}</div>` : ''}
    </div>
  `;
}
