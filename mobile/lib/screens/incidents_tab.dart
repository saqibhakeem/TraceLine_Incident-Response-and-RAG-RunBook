import 'package:flutter/material.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../util/time.dart';
import '../widgets/shared_widgets.dart';
import '../widgets/sla_clock.dart';
import 'incident_detail_screen.dart';

class IncidentsTab extends StatefulWidget {
  final AuthController controller;
  final bool active;
  final VoidCallback onNew;

  const IncidentsTab({super.key, required this.controller, required this.onNew, this.active = true});

  @override
  State<IncidentsTab> createState() => _IncidentsTabState();
}

class _IncidentsTabState extends State<IncidentsTab> {
  final _search = TextEditingController();
  String _status = 'ALL';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    await Future.wait([widget.controller.refreshIncidents(force: true), widget.controller.refreshTeamStats()]);
  }

  void _open(IncidentSummary incident) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => IncidentDetailScreen(controller: widget.controller, incidentId: incident.id),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller;
    final all = controller.incidents;
    final words = _search.text.toLowerCase().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
    final shown = all.where((i) {
      final text = '${i.title} ${i.serviceName} ${i.severity}'.toLowerCase();
      return (_status == 'ALL' || i.status.toUpperCase() == _status) && words.every(text.contains);
    }).toList();
    final error = controller.incidentsError;

    return Poller(
      every: const Duration(seconds: 30),
      active: widget.active,
      task: _refresh,
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
          children: [
            Text('Incidents', style: context.pageTitle),
            const SizedBox(height: 16),
            if (error != null) ...[ErrorNote(error, onRetry: _refresh), const SizedBox(height: 16)],
            if (!controller.hasLoadedIncidents) ...[
              if (error == null)
                const Padding(padding: EdgeInsets.all(48), child: Center(child: Spinner(size: 22))),
            ] else if (all.isEmpty)
              EmptyNote(
                title: 'No incidents yet',
                message: 'When something breaks, paste the error and TraceLine finds the steps in your runbooks.',
                action: ElevatedButton(onPressed: widget.onNew, child: const Text('Paste an error log')),
              )
            else ...[
              Segmented<String>(
                value: _status,
                options: const {'ALL': 'All', 'OPEN': 'Open', 'RESOLVED': 'Resolved'},
                onChanged: (value) => setState(() => _status = value),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _search,
                onChanged: (_) => setState(() {}),
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'Search title or service',
                  prefixIcon: Icon(Icons.search, size: 20, color: context.colors.inkFaint),
                ),
              ),
              const SizedBox(height: 8),
              if (shown.isEmpty) const EmptyNote(title: 'Nothing matches', message: 'Try another word or status.'),
              for (final (index, incident) in shown.indexed) ...[
                if (index > 0) const Divider(),
                _IncidentRow(
                  key: ValueKey(incident.id),
                  incident: incident,
                  target: controller.targetFor(serviceName: incident.serviceName),
                  onTap: () => _open(incident),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _IncidentRow extends StatelessWidget {
  final IncidentSummary incident;
  final int target;
  final VoidCallback onTap;

  const _IncidentRow({super.key, required this.incident, required this.target, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SeverityBadge(severity: incident.severity),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(incident.title, maxLines: 3, overflow: TextOverflow.ellipsis, style: context.strong),
                  const SizedBox(height: 2),
                  Text('${incident.serviceName}, ${timeAgo(incident.detectedAt)}', style: context.small),
                  const SizedBox(height: 2),
                  SlaNote(
                    isOpen: incident.isOpen,
                    detectedAt: incident.detectedAt,
                    mttrMinutes: incident.mttrMinutes,
                    breached: incident.slaBreached,
                    targetMinutes: target,
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right, size: 20, color: context.colors.inkFaint),
          ],
        ),
      ),
    );
  }
}
