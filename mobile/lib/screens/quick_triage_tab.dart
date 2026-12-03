import 'package:flutter/material.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';
import 'incident_detail_screen.dart';

class _SampleAlert {
  final String label;
  final String serviceName;
  final String log;

  const _SampleAlert(this.label, this.serviceName, this.log);
}

const _sampleAlerts = [
  _SampleAlert(
    'PostgreSQL Pool',
    'postgres-primary',
    'ERROR 2026-11-25T14:02:11Z psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections\nActive connection count: 100/100 (idle in transaction: 74)',
  ),
  _SampleAlert(
    'Redis OOM',
    'redis-cache',
    "OOM command not allowed when used memory > 'maxmemory' (98.4% saturated, policy allkeys-lru failed to evict volatile keys)\nRedis server on port 6379 rejecting client writes",
  ),
  _SampleAlert(
    'Stripe Webhook',
    'stripe-consumer',
    'CRITICAL 2026-11-25T14:15:22Z StripeWebhookDeliveryError: 504 Gateway Timeout while processing payment_intent.succeeded for customer cus_9824\nQueue backlog spike: 850 unacknowledged events in dead-letter exchange',
  ),
];

class QuickTriageTab extends StatefulWidget {
  final AuthController controller;

  const QuickTriageTab({super.key, required this.controller});

  @override
  State<QuickTriageTab> createState() => _QuickTriageTabState();
}

class _QuickTriageTabState extends State<QuickTriageTab> {
  final _logCtrl = TextEditingController();
  String? _selectedServiceId;
  bool _loading = false;
  String? _error;
  TriageResponse? _result;

  @override
  void dispose() {
    _logCtrl.dispose();
    super.dispose();
  }

  void _loadSample(_SampleAlert sample) {
    setState(() {
      _logCtrl.text = sample.log;
      final match = widget.controller.services
          .where((s) => s.name == sample.serviceName)
          .toList();
      _selectedServiceId = match.isNotEmpty ? match.first.id : null;
    });
  }

  Future<void> _runTriage() async {
    final raw = _logCtrl.text.trim();
    if (raw.isEmpty) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await widget.controller.api.triageIncident(
        rawLog: raw,
        serviceId: _selectedServiceId,
      );
      if (!mounted) return;
      setState(() => _result = res);
      await widget.controller.refreshIncidents(force: true);
      await widget.controller.refreshTeamStats();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final services = widget.controller.services;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Quick Mobile Triage',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Paste a Slack or PagerDuty error log to run grounded agent triage.',
                  style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String?>(
                  initialValue: _selectedServiceId,
                  decoration: const InputDecoration(
                    labelText: 'Target Service (Optional)',
                  ),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Auto-detect service from log'),
                    ),
                    ...services.map(
                      (s) => DropdownMenuItem<String?>(
                        value: s.id,
                        child: Text('${s.name} (SLA ${s.slaMinutes}m)'),
                      ),
                    ),
                  ],
                  onChanged: (val) => setState(() => _selectedServiceId = val),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _sampleAlerts
                      .map(
                        (sample) => ActionChip(
                          label: Text(sample.label),
                          onPressed: () => _loadSample(sample),
                          backgroundColor: AppColors.mutedSurface,
                          side: const BorderSide(color: AppColors.border),
                          labelStyle: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                      )
                      .toList(),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _logCtrl,
                  maxLines: 6,
                  style: AppTheme.mono(fontSize: 12, color: AppColors.canvas),
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: AppColors.obsidian,
                    hintText: 'Paste raw error log or stack trace...',
                    hintStyle: AppTheme.mono(
                      fontSize: 12,
                      color: const Color(0xFF94A3B8),
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: const BorderSide(color: AppColors.obsidianBorder),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: const BorderSide(color: AppColors.obsidianBorder),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: const BorderSide(
                        color: AppColors.accentBlue,
                        width: 1.5,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                ElevatedButton.icon(
                  onPressed: _loading ? null : _runTriage,
                  icon: _loading
                      ? const SizedBox(
                          width: 15,
                          height: 15,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.play_arrow, size: 18),
                  label: Text(_loading ? 'Running Agent Triage...' : 'Run Agent Triage'),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.sev1Bg,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AppColors.sev1Border),
                    ),
                    child: Text(
                      _error!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.sev1Text,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (_result != null) ...[
            const SizedBox(height: 16),
            _buildResultSection(context, _result!),
          ],
        ],
      ),
    );
  }

  Widget _buildResultSection(BuildContext context, TriageResponse res) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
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
                  SeverityBadge(severity: res.incident.severity),
                  const SizedBox(width: 8),
                  StatusBadge(status: res.incident.status),
                  const Spacer(),
                  TextButton(
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => IncidentDetailScreen(
                            controller: widget.controller,
                            incidentId: res.incident.id,
                          ),
                        ),
                      );
                    },
                    child: const Text(
                      'Open Incident',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.accentBlue,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                res.incident.title,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                ),
              ),
              if (res.mitigation.summary.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: const BoxDecoration(
                    color: AppColors.canvas,
                    border: Border(
                      left: BorderSide(color: AppColors.inkPrimary, width: 3),
                    ),
                  ),
                  child: Text(
                    res.mitigation.summary,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkPrimary,
                      height: 1.45,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        if (!res.mitigation.runbookFound) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppColors.sev3Bg,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.sev3Border),
            ),
            child: const Text(
              'Zero-Hallucination Guardrail Active: No matching runbooks met the 0.45 similarity threshold. Remediation commands are withheld.',
              style: TextStyle(
                fontSize: 12,
                color: AppColors.sev3Text,
                height: 1.4,
              ),
            ),
          ),
        ],
        if (res.mitigation.steps.isNotEmpty) ...[
          const SizedBox(height: 12),
          ...res.mitigation.steps.map(
            (step) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: MitigationStepCard(step: step),
            ),
          ),
        ],
      ],
    );
  }
}
