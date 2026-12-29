import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';

/// Shows a runbook, and starts at the cited section when there is one.
class DocumentScreen extends StatefulWidget {
  final ApiClient api;
  final DocumentItem document;
  final String? section;

  const DocumentScreen({super.key, required this.api, required this.document, this.section});

  @override
  State<DocumentScreen> createState() => _DocumentScreenState();
}

class _DocumentScreenState extends State<DocumentScreen> {
  final _cited = GlobalKey();
  List<DocumentChunk>? _chunks;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final chunks = await widget.api.getDocumentChunks(widget.document.id);
      if (!mounted) return;
      setState(() => _chunks = chunks);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final target = _cited.currentContext;
        if (target != null) Scrollable.ensureVisible(target);
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final chunks = _chunks;
    final first = chunks?.indexWhere((chunk) => chunk.sectionTitle == widget.section) ?? -1;
    final isMarkdown = widget.document.fileName.toLowerCase().endsWith('.md');

    return Scaffold(
      appBar: AppBar(title: Text(widget.document.fileName)),
      body: SafeArea(
        child: _error != null
            ? Padding(padding: const EdgeInsets.all(16), child: ErrorNote(_error!, onRetry: _load))
            : chunks == null
                ? const Center(child: Spinner(size: 22))
                : SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (final (index, chunk) in chunks.indexed)
                          Container(
                            key: index == first ? _cited : null,
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: chunk.sectionTitle == widget.section ? c.linkSoft : c.sunken,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: chunk.sectionTitle == widget.section ? c.linkLine : c.sunken,
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  chunk.sectionTitle,
                                  style: context.strong.copyWith(fontWeight: FontWeight.w600),
                                ),
                                const SizedBox(height: 8),
                                if (isMarkdown)
                                  MarkdownBody(data: chunk.content, styleSheet: markdownStyle(context))
                                else
                                  Text(chunk.content, style: context.soft),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
      ),
    );
  }
}
