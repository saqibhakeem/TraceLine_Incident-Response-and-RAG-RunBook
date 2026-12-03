import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';

class IncidentDetailScreen extends StatefulWidget {
  final AuthController controller;
  final String incidentId;

  const IncidentDetailScreen({
    super.key,
    required this.controller,
    required this.incidentId,
  });

  @override
  State<IncidentDetailScreen> createState() => _IncidentDetailScreenState();
}

class _IncidentDetailScreenState extends State<IncidentDetailScreen> {
  final _noteCtrl = TextEditingController();
  IncidentDetail? _detail;
  bool _loading = true;
  bool _postingNote = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadDetail();
  }

  @override
  void dispose() {
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadDetail() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.controller.api.getIncidentDetail(widget.incidentId);
      if (mounted) setState(() => _detail = res);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _postNote() async {
    final text = _noteCtrl.text.trim();
    if (text.isEmpty || _detail == null) return;

    setState(() => _postingNote = true);
    try {
      final created = await widget.controller.api.postIncidentEvent(
        incidentId: _detail!.id,
        note: text,
      );
      if (!mounted) return;
      _noteCtrl.clear();
      setState(() {
        _detail = IncidentDetail(
          id: _detail!.id,
          title: _detail!.title,
          serviceName: _detail!.serviceName,
          severity: _detail!.severity,
          status: _detail!.status,
          errorSignature: _detail!.errorSignature,
          rawLog: _detail!.rawLog,
          mitigation: _detail!.mitigation,
          postmortemMd: _detail!.postmortemMd,
          mttrMinutes: _detail!.mttrMinutes,
          slaBreached: _detail!.slaBreached,
          detectedAt: _detail!.detectedAt,
          resolvedAt: _detail!.resolvedAt,
          events: [..._detail!.events, created],
        );
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to post note: $e')),
      );
    } finally {
      if (mounted) setState(() => _postingNote = false);
    }
  }

  Future<void> _openResolveSheet() async {
    if (_detail == null) return;
    final rootCauseCtrl = TextEditingController();
    final stepsCtrl = TextEditingController();
    final formKey = GlobalKey<FormState>();
    bool submitting = false;
    String? sheetError;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                20,
                20,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: Form(
                key: formKey,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Resolve & Generate Post-Mortem',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkPrimary,
                      ),
                    ),
                    const SizedBox(height: 14),
                    if (sheetError != null) ...[
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppColors.sev1Bg,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: AppColors.sev1Border),
                        ),
                        child: Text(
                          sheetError!,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.sev1Text,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    TextFormField(
                      controller: rootCauseCtrl,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'Confirmed Root Cause',
                        hintText: 'e.g. Idle transactions exhausted DB pool',
                      ),
                      validator: (v) {
                        if (v == null || v.trim().length < 5) {
                          return 'Enter at least 5 characters';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: stepsCtrl,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'Remediation Steps Executed',
                        hintText: 'e.g. Terminated idle sessions and reloaded PgBouncer',
                      ),
                      validator: (v) {
                        if (v == null || v.trim().length < 5) {
                          return 'Enter at least 5 characters';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 16),
                    ElevatedButton(
                      onPressed: submitting
                          ? null
                          : () async {
                              if (!(formKey.currentState?.validate() ?? false)) {
                                return;
                              }
                              setSheetState(() {
                                submitting = true;
                                sheetError = null;
                              });
                              try {
                                await widget.controller.api.resolveIncident(
                                  incidentId: _detail!.id,
                                  rootCause: rootCauseCtrl.text,
                                  resolutionSteps: stepsCtrl.text,
                                );
                                await widget.controller.refreshIncidents(force: true);
                                await widget.controller.refreshTeamStats();
                                if (ctx.mounted) Navigator.of(ctx).pop();
                                await _loadDetail();
                              } catch (e) {
                                setSheetState(() {
                                  submitting = false;
                                  sheetError = e.toString();
                                });
                              }
                            },
                      child: submitting
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Mark Resolved & Index'),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );

    rootCauseCtrl.dispose();
    stepsCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Incident Detail'),
        actions: [
          if (_detail?.status == 'OPEN')
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: TextButton(
                onPressed: _openResolveSheet,
                style: TextButton.styleFrom(
                  backgroundColor: AppColors.obsidian,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
                child: const Text(
                  'Mark Resolved',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                ),
              ),
            ),
        ],
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: AppColors.obsidian),
            )
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      _error!,
                      style: const TextStyle(color: AppColors.sev1Text),
                    ),
                  ),
                )
              : _buildBody(),
    );
  }

  Widget _buildBody() {
    final inc = _detail!;
    return Column(
      children: [
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadDetail,
            child: ListView(
              padding: const EdgeInsets.all(16),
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
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          SeverityBadge(severity: inc.severity),
                          StatusBadge(status: inc.status),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.mutedSurface,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: Text(
                              inc.serviceName,
                              style: AppTheme.mono(
                                fontSize: 11,
                                color: AppColors.inkSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        inc.title,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                      if (inc.mttrMinutes != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          'MTTR: ${inc.mttrMinutes}m | SLA: ${inc.slaBreached == true ? 'BREACHED' : 'PASS'}',
                          style: AppTheme.mono(
                            fontSize: 11,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                      ],
                      if (inc.mitigation.summary.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: const BoxDecoration(
                            color: AppColors.canvas,
                            border: Border(
                              left: BorderSide(
                                color: AppColors.inkPrimary,
                                width: 3,
                              ),
                            ),
                          ),
                          child: Text(
                            inc.mitigation.summary,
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
                if (!inc.mitigation.runbookFound) ...[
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
                if (inc.mitigation.steps.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text(
                    'Cited Mitigation Steps',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 10),
                  ...inc.mitigation.steps.map(
                    (step) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: MitigationStepCard(step: step),
                    ),
                  ),
                ],
                if (inc.postmortemMd != null && inc.postmortemMd!.isNotEmpty) ...[
                  const SizedBox(height: 16),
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
                        const Text(
                          'Post-Mortem Report',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        const Divider(color: AppColors.border, height: 20),
                        MarkdownBody(
                          data: inc.postmortemMd!,
                          styleSheet: MarkdownStyleSheet(
                            p: const TextStyle(
                              fontSize: 13,
                              color: AppColors.inkSecondary,
                              height: 1.5,
                            ),
                            h1: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                              color: AppColors.inkPrimary,
                            ),
                            h2: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: AppColors.inkPrimary,
                            ),
                            code: AppTheme.mono(
                              fontSize: 12,
                              color: AppColors.inkPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                const Text(
                  'Incident Timeline',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: inc.events.isEmpty
                      ? const Padding(
                          padding: EdgeInsets.all(16),
                          child: Text(
                            'No timeline updates recorded yet.',
                            style: TextStyle(
                              fontSize: 12,
                              color: AppColors.inkMuted,
                            ),
                          ),
                        )
                      : Column(
                          children: inc.events.asMap().entries.map((entry) {
                            final idx = entry.key;
                            final ev = entry.value;
                            return Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                border: idx == 0
                                    ? null
                                    : const Border(
                                        top: BorderSide(color: AppColors.border),
                                      ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    ev.authorEmail,
                                    style: AppTheme.mono(
                                      fontSize: 11,
                                      color: AppColors.inkMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    ev.note,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: AppColors.inkPrimary,
                                    ),
                                  ),
                                ],
                              ),
                            );
                          }).toList(),
                        ),
                ),
              ],
            ),
          ),
        ),
        if (inc.status == 'OPEN')
          Container(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
            decoration: const BoxDecoration(
              color: AppColors.surface,
              border: Border(top: BorderSide(color: AppColors.border)),
            ),
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _noteCtrl,
                      decoration: const InputDecoration(
                        hintText: 'Add timeline note...',
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _postingNote ? null : _postNote,
                    child: _postingNote
                        ? const SizedBox(
                            width: 15,
                            height: 15,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text('Post'),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
