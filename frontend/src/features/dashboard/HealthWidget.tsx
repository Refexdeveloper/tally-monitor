import { Box, Card, Chip, Dialog, IconButton, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { motion } from 'framer-motion';
import { Bot, CloudCog, Database, History, RefreshCw, Server, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ComponentStatus, IntegrationHealth } from '@/api/types';
import { DialogHeader } from '@/components/common/Dialogs';
import { ComponentStatusBadge, StatusDot } from '@/components/common/StatusChip';
import { ErrorState } from '@/components/common/States';
import { COMPONENT_STATUS_META } from '@/config/status';
import { timeAgo } from '@/utils/format';

function Row({ icon: Icon, label, status, detail, onClick, badge }: { icon: LucideIcon; label: string; status?: ComponentStatus; detail: string; onClick?: () => void; badge?: ReactNode }) {
  const theme = useTheme();
  const color = status ? COMPONENT_STATUS_META[status].color : theme.palette.text.secondary;
  return (
    <Stack
      component={onClick ? 'button' : 'div'}
      type={onClick ? 'button' : undefined}
      direction="row"
      spacing={1.5}
      onClick={onClick}
      sx={{
        alignItems: 'center',
        py: 1.1,
        width: '100%',
        textAlign: 'left',
        font: 'inherit',
        color: 'inherit',
        border: 0,
        bgcolor: 'transparent',
        cursor: onClick ? 'pointer' : 'default',
        borderRadius: 2,
        px: onClick ? 0.5 : 0,
        mx: onClick ? -0.5 : 0,
        '&:hover': onClick ? { bgcolor: alpha(theme.palette.text.primary, 0.04) } : undefined,
      }}
    >
      <Box sx={{ width: 38, height: 38, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: alpha(color, 0.14), color, flexShrink: 0 }}>
        <Icon size={19} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle2">{label}</Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div" title={detail}>
          {detail}
        </Typography>
      </Box>
      {badge ?? (status && <ComponentStatusBadge status={status} />)}
    </Stack>
  );
}

function countLabel(items: { status: ComponentStatus }[]) {
  const online = items.filter((i) => i.status === 'UP').length;
  const offline = items.filter((i) => i.status === 'DOWN').length;
  const unknown = items.filter((i) => i.status === 'UNKNOWN').length;
  const parts = [
    online ? `${online} online` : null,
    offline ? `${offline} offline` : null,
    unknown ? `${unknown} not checked` : null,
  ].filter(Boolean);
  return parts.join(' · ') || 'None';
}

function summaryStatus(items: { status: ComponentStatus }[]): ComponentStatus {
  if (items.length === 0) return 'NOT_CONFIGURED';
  if (items.every((i) => i.status === 'UP')) return 'UP';
  if (items.every((i) => i.status === 'UNKNOWN')) return 'UNKNOWN';
  if (items.some((i) => i.status === 'UP')) return 'DEGRADED';
  return 'DOWN';
}

function SummaryBadge({ items }: { items: { status: ComponentStatus }[] }) {
  const online = items.filter((i) => i.status === 'UP').length;
  const mixed = online > 0 && online < items.length;
  if (!mixed) return <ComponentStatusBadge status={summaryStatus(items)} />;
  const color = COMPONENT_STATUS_META.UP.color;
  return <Chip size="small" label={`${online} online`} icon={<StatusDot color={color} pulse size={7} />} sx={{ bgcolor: alpha(color, 0.14), color, '& .MuiChip-icon': { ml: 1, mr: -0.25 } }} />;
}

function uptime(seconds: number) {
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h`;
  return `${Math.round(seconds / 86400)} d`;
}

export function HealthWidget({ data, loading, error, onRefresh, refreshing }: { data?: IntegrationHealth; loading: boolean; error?: string | null; onRefresh: () => void; refreshing: boolean }) {
  const theme = useTheme();
  const overall = data?.overall;
  const [open, setOpen] = useState<'agents' | 'tally' | null>(null);

  return (
    <Card component={motion.div} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} sx={{ p: 3, height: '100%' }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          {overall && <StatusDot color={COMPONENT_STATUS_META[overall].color} pulse={overall === 'UP'} />}
          <Typography variant="h6">Integration health</Typography>
        </Stack>
        <Tooltip title={data ? `Checked ${timeAgo(data.checkedAt)}` : 'Refresh'}>
          <IconButton size="small" onClick={onRefresh} aria-label="Refresh health" disabled={refreshing}>
            <motion.span style={{ display: 'grid' }} animate={refreshing ? { rotate: 360 } : { rotate: 0 }} transition={refreshing ? { repeat: Infinity, duration: 1, ease: 'linear' } : { duration: 0 }}>
              <RefreshCw size={17} />
            </motion.span>
          </IconButton>
        </Tooltip>
      </Stack>

      {loading ? (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} variant="rounded" height={40} />
          ))}
        </Stack>
      ) : error || !data ? (
        <ErrorState message={error ?? 'Health information unavailable'} onRetry={onRefresh} compact />
      ) : (
        <Box sx={{ '& > *:not(:last-child)': { borderBottom: `1px dashed ${theme.palette.divider}` } }}>
          <Row icon={CloudCog} label="Cloud API" status={data.api.status} detail={`v${data.api.version} · ${data.api.environment} · up ${uptime(data.api.uptimeSeconds)}`} />
          <Row
            icon={Database}
            label="MySQL database"
            status={data.database.status}
            detail={data.database.status === 'UP' ? `Responding in ${data.database.latencyMs} ms` : (data.database.error ?? 'Not reachable')}
          />
          <Row
            icon={Bot}
            label="Tally Bridge Agent"
            status={data.agents.items.some((i) => i.status === 'UP') ? 'UP' : summaryStatus(data.agents.items)}
            badge={data.agents.items.length > 0 ? <SummaryBadge items={data.agents.items} /> : undefined}
            onClick={data.agents.items.length > 0 ? () => setOpen('agents') : undefined}
            detail={data.agents.items.length === 0 ? 'No agent registered yet' : countLabel(data.agents.items)}
          />
          <Row
            icon={Server}
            label="TallyPrime"
            status={data.tally.items.some((i) => i.status === 'UP') ? 'UP' : summaryStatus(data.tally.items)}
            badge={data.tally.items.length > 0 ? <SummaryBadge items={data.tally.items} /> : undefined}
            onClick={data.tally.items.length > 0 ? () => setOpen('tally') : undefined}
            detail={data.tally.items.length === 0 ? 'No Tally server configured' : countLabel(data.tally.items)}
          />
          <Row icon={History} label="Last successful sync" detail={data.lastSuccessfulSync ? `Voucher verified ${timeAgo(data.lastSuccessfulSync)}` : 'No verified postings yet'} />
          <Row
            icon={TriangleAlert}
            label="Last failed job"
            detail={data.lastFailedJob ? `${data.lastFailedJob.company} · ${data.lastFailedJob.errorCode ?? 'ERROR'} · ${timeAgo(data.lastFailedJob.at)}` : 'No failed jobs'}
          />
        </Box>
      )}
      <Dialog open={open !== null} onClose={() => setOpen(null)} maxWidth="sm" fullWidth>
        <DialogHeader
          title={open === 'agents' ? 'Bridge Agents' : 'Tally servers'}
          subtitle={open === 'agents' ? 'Each agent that can reach a TallyPrime server.' : 'Each TallyPrime server and whether it is online.'}
          onClose={() => setOpen(null)}
        />
        <Box sx={{ px: 3, pb: 2.5, '& > *:not(:last-child)': { borderBottom: `1px dashed ${theme.palette.divider}` } }}>
          {open === 'agents' &&
            data?.agents.items.map((a) => (
              <Row key={a.uuid} icon={Bot} label={a.name} status={a.status} detail={[a.hostname, a.lastHeartbeatAt ? `heartbeat ${timeAgo(a.lastHeartbeatAt)}` : 'never connected'].filter(Boolean).join(' · ')} />
            ))}
          {open === 'tally' &&
            data?.tally.items.map((s) => (
              <Row
                key={s.uuid}
                icon={Server}
                label={s.name}
                status={s.status}
                detail={[s.endpoint, s.release ? `TallyPrime ${s.release}` : null, s.lastHealthCheckAt ? `checked ${timeAgo(s.lastHealthCheckAt)}` : 'awaiting first agent check', s.status === 'DOWN' && s.lastError ? s.lastError : null].filter(Boolean).join(' · ')}
              />
            ))}
        </Box>
      </Dialog>
    </Card>
  );
}
