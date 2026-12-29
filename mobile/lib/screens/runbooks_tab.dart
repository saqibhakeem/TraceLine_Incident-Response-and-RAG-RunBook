import 'package:flutter/material.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../util/time.dart';
import '../widgets/shared_widgets.dart';
import 'document_screen.dart';

class RunbooksTab extends StatelessWidget {
  final AuthController controller;

  const RunbooksTab({super.key, required this.controller});

  Future<void> _refresh() async {
    await Future.wait([controller.refreshServices(), controller.refreshDocuments()]);
  }

  @override
  Widget build(BuildContext context) {
    final documents = controller.documents;
    final services = controller.services;
    final guides = documents?.where((d) => d.docType != 'post_mortem').toList() ?? const <DocumentItem>[];
    final known = {for (final s in services) s.id};
    final shared = guides.where((d) => !known.contains(d.serviceId)).toList();
    final reports = documents?.where((d) => d.docType == 'post_mortem').toList() ?? const <DocumentItem>[];
    bool covered(ServiceModel s) => guides.any((d) => d.serviceId == s.id && d.docType == 'runbook');
    // A gap should be seen before the outage, so it goes first
    final ordered = [...services.where((s) => !covered(s)), ...services.where(covered)];

    Widget row(DocumentItem document) => _DocumentRow(
          document: document,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => DocumentScreen(api: controller.api, document: document)),
          ),
        );

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        children: [
          Text('Runbooks', style: context.pageTitle),
          const SizedBox(height: 4),
          Text('TraceLine only suggests steps it finds here. Add and remove runbooks in the web app.', style: context.soft),
          const SizedBox(height: 20),
          if (documents == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: Spinner(size: 22)))
          else if (documents.isEmpty && services.isEmpty)
            const EmptyNote(
              title: 'No runbooks yet',
              message: 'Open TraceLine in a browser to upload your own, or to add the sample runbooks.',
            )
          else ...[
            for (final service in ordered) ...[
              const Divider(),
              const SizedBox(height: 14),
              Text(service.name, style: context.strong.copyWith(fontWeight: FontWeight.w600)),
              Text('Fix within ${minutesSpan(service.slaMinutes.toDouble())}', style: context.small),
              for (final document in guides.where((d) => d.serviceId == service.id)) row(document),
              if (!covered(service))
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(
                    children: [
                      Icon(Icons.warning_amber, size: 18, color: context.colors.warn),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text('No runbook yet', style: context.strong.copyWith(color: context.colors.warn)),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 14),
            ],
            if (shared.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('For all services', style: context.sectionTitle),
              for (final document in shared) row(document),
            ],
            if (reports.isNotEmpty) ...[
              const SizedBox(height: 24),
              Text('Post-mortems', style: context.sectionTitle),
              const SizedBox(height: 4),
              Text('Added when an incident is resolved. TraceLine never takes commands from them.', style: context.soft),
              for (final document in reports) row(document),
            ],
          ],
        ],
      ),
    );
  }
}

class _DocumentRow extends StatelessWidget {
  final DocumentItem document;
  final VoidCallback onTap;

  const _DocumentRow({required this.document, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final type = switch (document.docType) {
      'architecture' => 'Architecture',
      'post_mortem' => 'Post-mortem',
      _ => 'Runbook',
    };
    final sections = '${document.chunkCount} ${document.chunkCount == 1 ? 'section' : 'sections'}';
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            Icon(Icons.description_outlined, size: 20, color: context.colors.inkFaint),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(document.fileName, style: context.strong),
                  Text('$type, $sections', style: context.small),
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
