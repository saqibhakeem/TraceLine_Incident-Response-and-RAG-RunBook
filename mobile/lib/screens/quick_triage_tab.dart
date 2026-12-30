import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../util/time.dart';
import '../widgets/shared_widgets.dart';
import '../widgets/sla_clock.dart';

const _samples = [
  (
    label: 'Postgres connections full',
    service: 'postgres-primary',
    log:
        'ERROR 2026-11-25T14:02:11Z psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections\nActive connection count: 100/100 (idle in transaction: 74)',
  ),
  (
    label: 'Redis out of memory',
    service: 'redis-cache',
    log:
        "OOM command not allowed when used memory > 'maxmemory' (98.4% saturated, policy allkeys-lru failed to evict volatile keys)\nRedis server on port 6379 rejecting client writes",
  ),
  (
    label: 'Stripe webhooks failing',
    service: 'stripe-consumer',
    log:
        'CRITICAL 2026-11-25T14:15:22Z StripeWebhookDeliveryError: 504 Gateway Timeout while processing payment_intent.succeeded for customer cus_9824\nQueue backlog spike: 850 unacknowledged events in dead-letter exchange',
  ),
];

class QuickTriageTab extends StatefulWidget {
  final AuthController controller;
  final ValueChanged<String> onReady;

  const QuickTriageTab({super.key, required this.controller, required this.onReady});

  @override
  State<QuickTriageTab> createState() => _QuickTriageTabState();
}

class _QuickTriageTabState extends State<QuickTriageTab> {
  static const _maxChars = 400000;

  final _log = TextEditingController();
  final Set<String> _agents = {};
  String? _serviceId;
  DateTime? _startedAt;
  String? _error;

  @override
  void dispose() {
    _log.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _agents.clear();
      _error = null;
      _startedAt = DateTime.now();
    });
    final controller = widget.controller;
    String? readyId;
    try {
      final result = await controller.api.triageIncident(
        rawLog: _log.text.trim(),
        serviceId: _serviceId,
        onAgent: (agent) {
          if (mounted) setState(() => _agents.add(agent));
        },
      );
      readyId = result.incident.id;
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
    // A dropped connection can still leave a saved incident behind
    await Future.wait([controller.refreshIncidents(force: true), controller.refreshTeamStats()]);
    if (!mounted) return;
    setState(() {
      _startedAt = null;
      if (readyId != null) {
        _log.clear();
        _serviceId = null;
      }
    });
    if (readyId != null) widget.onReady(readyId);
  }

  @override
  Widget build(BuildContext context) {
    final running = _startedAt != null;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
      children: [
        Text('What is broken?', style: context.pageTitle),
        const SizedBox(height: 4),
        Text('Paste the error. TraceLine finds the steps in your runbooks.', style: context.soft),
        const SizedBox(height: 20),
        if (_error != null && !running) ...[ErrorNote(_error!), const SizedBox(height: 16)],
        if (running) _Progress(startedAt: _startedAt!, agents: _agents) else ..._composer(context),
      ],
    );
  }

  List<Widget> _composer(BuildContext context) {
    final c = context.colors;
    final services = widget.controller.services;
    final noRunbooks = widget.controller.documents?.isEmpty ?? false;
    final length = _log.text.trim().length;
    OutlineInputBorder border(Color color, double width) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: color, width: width));

    return [
      if (noRunbooks) ...[
        Text(
          'Your team has no runbooks yet, so TraceLine has nothing to take steps from. Add some in the web app.',
          style: context.body.copyWith(color: c.warn),
        ),
        const SizedBox(height: 16),
      ],
      TextField(
        controller: _log,
        minLines: 8,
        maxLines: 14,
        autocorrect: false,
        enableSuggestions: false,
        keyboardType: TextInputType.multiline,
        onChanged: (_) => setState(() {}),
        style: AppTheme.mono(color: c.termInk, height: 1.6),
        cursorColor: c.termInk,
        decoration: InputDecoration(
          fillColor: c.term,
          contentPadding: const EdgeInsets.all(16),
          hintText: 'Paste an error log, stack trace or alert',
          hintStyle: AppTheme.mono(color: c.termFaint, height: 1.6),
          enabledBorder: border(c.termLine, 1),
          focusedBorder: border(c.link, 2),
        ),
      ),
      const SizedBox(height: 4),
      Wrap(
        spacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text('Try:', style: context.small),
          for (final sample in _samples)
            TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero, textStyle: context.small),
              onPressed: () => setState(() {
                _log.text = sample.log;
                _serviceId = services.where((s) => s.name == sample.service).firstOrNull?.id;
              }),
              child: Text(sample.label),
            ),
        ],
      ),
      const SizedBox(height: 8),
      DropdownButtonFormField<String?>(
        // A new key makes the field show a service picked by a sample
        key: ValueKey(_serviceId),
        initialValue: services.any((s) => s.id == _serviceId) ? _serviceId : null,
        isExpanded: true,
        style: context.body,
        dropdownColor: c.surface,
        items: [
          const DropdownMenuItem<String?>(value: null, child: Text('Find the service from the log')),
          for (final service in services)
            DropdownMenuItem<String?>(value: service.id, child: Text(service.name, overflow: TextOverflow.ellipsis)),
        ],
        onChanged: (value) => setState(() => _serviceId = value),
      ),
      const SizedBox(height: 12),
      if (length > _maxChars) ...[
        Text('This log is too long. Keep the part around the first error.', style: context.body.copyWith(color: c.bad)),
        const SizedBox(height: 12),
      ],
      ElevatedButton(onPressed: length < 5 || length > _maxChars ? null : _run, child: const Text('Find the fix')),
      const SizedBox(height: 14),
      Text(
        'Passwords, tokens and keys that TraceLine recognises are removed before the log is saved or sent to the AI. '
        'It cannot recognise every secret, so check the log first.',
        style: context.small,
      ),
    ];
  }
}

class _Progress extends StatelessWidget {
  final DateTime startedAt;
  final Set<String> agents;

  const _Progress({required this.startedAt, required this.agents});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final searched = agents.contains('ResearcherAgent');
    final stages = [
      ('Reading the log', searched || agents.contains('TriageAgent')),
      ('Searching your runbooks and past incidents', searched),
      ('Writing the steps and checking every command', agents.contains('CommanderAgent')),
    ];
    final current = stages.indexWhere((stage) => !stage.$2);

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text('Finding the fix', style: context.sectionTitle)),
              Ticking(
                active: true,
                builder: (context, now) => Text(span(now.difference(startedAt)), style: context.small),
              ),
            ],
          ),
          for (final (index, stage) in stages.indexed) ...[
            const SizedBox(height: 18),
            Row(
              children: [
                SizedBox.square(
                  dimension: 24,
                  child: stage.$2
                      ? Icon(Icons.check_circle, color: c.goodSolid, semanticLabel: 'Done')
                      : index == current
                          ? const Center(child: Spinner())
                          : Icon(Icons.circle_outlined, color: c.lineStrong),
                ),
                const SizedBox(width: 12),
                Expanded(child: Text(stage.$1, style: index == current ? context.strong : context.soft)),
              ],
            ),
          ],
          const SizedBox(height: 20),
          Text(
            'This usually takes under a minute. You can open other tabs, and TraceLine will tell you when it is ready.',
            style: context.small,
          ),
        ],
      ),
    );
  }
}
