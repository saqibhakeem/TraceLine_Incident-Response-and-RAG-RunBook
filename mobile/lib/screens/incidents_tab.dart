import 'dart:async';
import 'package:flutter/material.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';
import 'incident_detail_screen.dart';

class IncidentsTab extends StatefulWidget {
  final AuthController controller;

  const IncidentsTab({super.key, required this.controller});

  @override
  State<IncidentsTab> createState() => _IncidentsTabState();
}

class _IncidentsTabState extends State<IncidentsTab> {
  String _filter = 'ALL';
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  String _formatElapsed(String detectedAtIso) {
    final parsed = DateTime.tryParse(detectedAtIso);
    if (parsed == null) return '--';
    final diff = DateTime.now().toUtc().difference(parsed.toUtc());
    if (diff.isNegative) return '0s';
    final hours = diff.inHours;
    final mins = diff.inMinutes.remainder(60);
    final secs = diff.inSeconds.remainder(60);
    if (hours > 0) return '${hours}h ${mins}m';
    return '${mins}m ${secs}s';
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.controller.incidents;
    final filtered = _filter == 'ALL'
        ? all
        : all.where((i) => i.status.toUpperCase() == _filter).toList();

    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
          decoration: const BoxDecoration(
            color: AppColors.surface,
            border: Border(bottom: BorderSide(color: AppColors.border)),
          ),
          child: Row(
            children: ['ALL', 'OPEN', 'RESOLVED'].map((tab) {
              final selected = _filter == tab;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(tab),
                  selected: selected,
                  onSelected: (_) => setState(() => _filter = tab),
                  showCheckmark: false,
                  backgroundColor: AppColors.mutedSurface,
                  selectedColor: AppColors.obsidian,
                  labelStyle: AppTheme.mono(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: selected ? Colors.white : AppColors.inkSecondary,
                  ),
                  side: BorderSide(
                    color: selected ? AppColors.obsidian : AppColors.border,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
              );
            }).toList(),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async {
              await widget.controller.refreshIncidents(force: true);
              await widget.controller.refreshTeamStats();
            },
            child: widget.controller.incidentsLoading &&
                    !widget.controller.hasLoadedIncidents
                ? const Center(
                    child: CircularProgressIndicator(color: AppColors.obsidian),
                  )
                : filtered.isEmpty
                    ? ListView(
                        padding: const EdgeInsets.all(24),
                        children: [
                          const SizedBox(height: 60),
                          Container(
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              color: AppColors.surface,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: Column(
                              children: [
                                Container(
                                  width: 44,
                                  height: 44,
                                  decoration: const BoxDecoration(
                                    color: AppColors.mutedSurface,
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(
                                    Icons.check_circle_outline,
                                    color: AppColors.inkSecondary,
                                  ),
                                ),
                                const SizedBox(height: 12),
                                Text(
                                  'No $_filter incidents found',
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.inkPrimary,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                const Text(
                                  'Pull to refresh or run Quick Triage to log an incident.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: AppColors.inkMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 10),
                        itemBuilder: (context, idx) {
                          final inc = filtered[idx];
                          return _IncidentCard(
                            incident: inc,
                            elapsed: inc.status == 'OPEN'
                                ? _formatElapsed(inc.detectedAt)
                                : 'Resolved',
                            onTap: () async {
                              await Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => IncidentDetailScreen(
                                    controller: widget.controller,
                                    incidentId: inc.id,
                                  ),
                                ),
                              );
                            },
                          );
                        },
                      ),
          ),
        ),
      ],
    );
  }
}

class _IncidentCard extends StatelessWidget {
  final IncidentSummary incident;
  final String elapsed;
  final VoidCallback onTap;

  const _IncidentCard({
    required this.incident,
    required this.elapsed,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isOpen = incident.status == 'OPEN';
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                SeverityBadge(severity: incident.severity),
                const SizedBox(width: 8),
                StatusBadge(status: incident.status),
                const Spacer(),
                Row(
                  children: [
                    Icon(
                      Icons.schedule,
                      size: 13,
                      color: isOpen ? AppColors.sev1Text : AppColors.inkMuted,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      elapsed,
                      style: AppTheme.mono(
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                        color: isOpen ? AppColors.sev1Text : AppColors.inkMuted,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              incident.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.inkPrimary,
                height: 1.35,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.mutedSurface,
                    borderRadius: BorderRadius.circular(5),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    incident.serviceName,
                    style: AppTheme.mono(
                      fontSize: 11,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                ),
                const Spacer(),
                const Icon(
                  Icons.chevron_right,
                  size: 18,
                  color: AppColors.inkMuted,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
