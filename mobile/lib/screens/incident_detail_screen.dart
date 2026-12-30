import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../util/steps.dart';
import '../util/time.dart';
import '../widgets/shared_widgets.dart';
import '../widgets/sla_clock.dart';
import 'document_screen.dart';
import 'resolve_screen.dart';

const _webUrl = String.fromEnvironment('WEB_URL', defaultValue: 'https://traceline-rose.vercel.app');

class IncidentDetailScreen extends StatefulWidget {
  final AuthController controller;
  final String incidentId;

  const IncidentDetailScreen({super.key, required this.controller, required this.incidentId});

  @override
  State<IncidentDetailScreen> createState() => _IncidentDetailScreenState();
}

class _IncidentDetailScreenState extends State<IncidentDetailScreen> {
  final _note = TextEditingController();
  IncidentDetail? _incident;
  String? _error;
  bool _posting = false;
  int? _savingStep;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final incident = await widget.controller.api.getIncidentDetail(widget.incidentId);
      if (mounted) {
        setState(() {
          _incident = incident;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  void _say(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<bool> _addNote(String text) async {
    try {
      final event = await widget.controller.api.postIncidentEvent(incidentId: widget.incidentId, note: text);
      if (mounted) setState(() => _incident = _incident?.withEvent(event));
      return true;
    } catch (e) {
      if (mounted) _say(e.toString());
      return false;
    }
  }

  Future<void> _postNote() async {
    final text = _note.text.trim();
    if (text.isEmpty || _posting) return;
    setState(() => _posting = true);
    final saved = await _addNote(text);
    if (!mounted) return;
    if (saved) _note.clear();
    setState(() => _posting = false);
  }

  Future<void> _markDone(MitigationStep step) async {
    HapticFeedback.lightImpact();
    setState(() => _savingStep = step.stepNumber);
    await _addNote(doneNote(step));
    if (mounted) setState(() => _savingStep = null);
  }

  Future<void> _openSource(Citation citation) async {
    if (widget.controller.documents == null) await widget.controller.refreshDocuments();
    if (!mounted) return;
    final document = widget.controller.documents?.where((d) => d.fileName == citation.sourceFile).firstOrNull;
    if (document == null) {
      _say('${citation.sourceFile} could not be found in your runbooks.');
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => DocumentScreen(
          api: widget.controller.api,
          document: document,
          section: citation.sectionTitle,
        ),
      ),
    );
  }

  Future<void> _resolve(IncidentDetail incident) async {
    final done = stepsDone(incident.events);
    final resolved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => ResolveScreen(
          api: widget.controller.api,
          incidentId: incident.id,
          doneSteps: [
            for (final step in incident.mitigation.steps)
              if (done.containsKey(step.stepNumber)) step.action,
          ],
        ),
      ),
    );
    if (resolved != true || !mounted) return;
    _say('Incident resolved. The post-mortem is ready.');
    final controller = widget.controller;
    await Future.wait([
      _load(),
      controller.refreshIncidents(force: true),
      controller.refreshTeamStats(),
      controller.refreshDocuments(),
    ]);
  }

  Future<void> _copyLink() async {
    await Clipboard.setData(ClipboardData(text: '$_webUrl/incidents/${widget.incidentId}'));
    if (mounted) _say('Link copied');
  }

  @override
  Widget build(BuildContext context) {
    final incident = _incident;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Incident'),
        actions: [
          IconButton(onPressed: _copyLink, tooltip: 'Copy link', icon: const Icon(Icons.link)),
          const SizedBox(width: 4),
        ],
      ),
      body: SafeArea(
        child: incident == null
            ? _error == null
                ? const Center(child: Spinner(size: 22))
                : Padding(padding: const EdgeInsets.all(16), child: ErrorNote(_error!, onRetry: _load))
            : Poller(
                every: const Duration(seconds: 15),
                active: incident.isOpen,
                task: _load,
                child: Column(
                  children: [
                    Expanded(
                      child: RefreshIndicator(onRefresh: _load, child: _content(context, incident)),
                    ),
                    if (incident.isOpen) _noteBar(context),
                  ],
                ),
              ),
      ),
    );
  }

  Widget _content(BuildContext context, IncidentDetail incident) {
    final c = context.colors;
    final plan = incident.mitigation;
    final done = stepsDone(incident.events);
    final report = incident.postmortemMd ?? '';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
      children: [
        if (_error != null) ...[
          ErrorNote('Live updates stopped. $_error', onRetry: _load),
          const SizedBox(height: 16),
        ],
        Text(incident.title, style: context.pageTitle),
        const SizedBox(height: 10),
        Wrap(
          spacing: 10,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SeverityBadge(severity: incident.severity),
            Text(incident.serviceName, style: context.soft),
            Text('Started ${timeAgo(incident.detectedAt)}', style: context.soft),
            if (!incident.isOpen) Text('Resolved', style: context.strong.copyWith(color: c.good)),
          ],
        ),
        const SizedBox(height: 16),
        SlaClock(
          isOpen: incident.isOpen,
          detectedAt: incident.detectedAt,
          mttrMinutes: incident.mttrMinutes,
          breached: incident.slaBreached,
          targetMinutes: widget.controller.targetFor(
            serviceId: incident.serviceId,
            serviceName: incident.serviceName,
          ),
        ),
        if (incident.isOpen) ...[
          const SizedBox(height: 12),
          ElevatedButton(onPressed: () => _resolve(incident), child: const Text('Resolve incident')),
        ],
        if (report.isNotEmpty)
          _Section(
            title: 'Post-mortem',
            child: MarkdownBody(data: report, styleSheet: markdownStyle(context)),
          ),
        if (incident.hypothesis.isNotEmpty || plan.summary.isNotEmpty)
          _Section(
            title: 'What is probably wrong',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (incident.hypothesis.isNotEmpty) Text(incident.hypothesis, style: context.body),
                if (incident.hypothesis.isNotEmpty && plan.summary.isNotEmpty) const SizedBox(height: 10),
                if (plan.summary.isNotEmpty) Text(plan.summary, style: context.soft),
              ],
            ),
          ),
        _Section(
          title: incident.isOpen ? 'What to do' : 'The steps TraceLine suggested',
          note: done.isEmpty || plan.steps.isEmpty ? null : '${done.length} of ${plan.steps.length} done',
          child: plan.steps.isEmpty
              ? const NoRunbookNote()
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (index, step) in plan.steps.indexed) ...[
                      if (index > 0) const SizedBox(height: 28),
                      StepView(
                        step: step,
                        doneBy: done[step.stepNumber],
                        saving: _savingStep == step.stepNumber,
                        onDone: incident.isOpen ? () => _markDone(step) : null,
                        onSource: _openSource,
                      ),
                    ],
                  ],
                ),
        ),
        _Section(
          title: 'Timeline',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final event in incident.events)
                Padding(
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(event.note, style: context.body),
                      Text('${authorName(event.authorEmail)}, ${clockTime(event.createdAt)}', style: context.small),
                    ],
                  ),
                ),
            ],
          ),
        ),
        if (plan.pastIncidentMatches.isNotEmpty)
          _Section(
            title: 'Seen before',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final match in plan.pastIncidentMatches)
                  InkWell(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) =>
                            IncidentDetailScreen(controller: widget.controller, incidentId: match.incidentId),
                      ),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(match.title, style: context.strong.copyWith(color: c.link)),
                          Text(
                            match.resolutionSummary,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: context.small,
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        const SizedBox(height: 24),
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          childrenPadding: const EdgeInsets.only(bottom: 12),
          shape: Border(top: BorderSide(color: c.line), bottom: BorderSide(color: c.line)),
          collapsedShape: Border(top: BorderSide(color: c.line), bottom: BorderSide(color: c.line)),
          iconColor: c.inkFaint,
          collapsedIconColor: c.inkFaint,
          title: Text('Original log', style: context.strong),
          children: [
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: c.term, borderRadius: BorderRadius.circular(8)),
              child: SelectableText(incident.rawLog, style: AppTheme.mono(color: c.termInk, height: 1.6)),
            ),
          ],
        ),
      ],
    );
  }

  Widget _noteBar(BuildContext context) {
    final c = context.colors;
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 10, 10),
      decoration: BoxDecoration(color: c.surface, border: Border(top: BorderSide(color: c.line))),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _note,
              maxLength: 4000,
              minLines: 1,
              maxLines: 4,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(hintText: 'Add an update for the team', counterText: ''),
            ),
          ),
          const SizedBox(width: 6),
          IconButton(
            onPressed: _posting ? null : _postNote,
            tooltip: 'Post update',
            icon: _posting ? const Spinner() : const Icon(Icons.send),
          ),
        ],
      ),
    );
  }
}

class _Section extends StatelessWidget {
  final String title;
  final String? note;
  final Widget child;

  const _Section({required this.title, required this.child, this.note});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 32),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text(title, style: context.sectionTitle)),
              if (note != null) Text(note!, style: context.small),
            ],
          ),
          const SizedBox(height: 14),
          child,
        ],
      ),
    );
  }
}
