import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../models/models.dart';
import '../theme/app_theme.dart';
import '../util/steps.dart';

class Logo extends StatelessWidget {
  final double size;

  const Logo({super.key, this.size = 28});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: context.colors.action, borderRadius: BorderRadius.circular(size * 0.22)),
      child: Icon(Icons.terminal, color: context.colors.actionInk, size: size * 0.58),
    );
  }
}

class SeverityBadge extends StatelessWidget {
  final String severity;

  const SeverityBadge({super.key, required this.severity});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (background, text, border) = switch (severity.toUpperCase()) {
      'SEV-1' => (c.badSolid, Colors.white, c.badSolid),
      'SEV-2' => (c.badSoft, c.bad, c.badLine),
      'SEV-3' => (c.warnSoft, c.warn, c.warnLine),
      _ => (c.sunken, c.inkSoft, c.line),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(5),
        border: Border.all(color: border),
      ),
      child: Text(severity, style: TextStyle(fontSize: 12, height: 1.35, fontWeight: FontWeight.w600, color: text)),
    );
  }
}

class CopyButton extends StatefulWidget {
  final String text;
  final Color? color;

  const CopyButton({super.key, required this.text, this.color});

  @override
  State<CopyButton> createState() => _CopyButtonState();
}

class _CopyButtonState extends State<CopyButton> {
  bool _copied = false;

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.text));
    HapticFeedback.lightImpact();
    if (!mounted) return;
    setState(() => _copied = true);
    await Future<void>.delayed(const Duration(seconds: 2));
    if (mounted) setState(() => _copied = false);
  }

  @override
  Widget build(BuildContext context) {
    return TextButton.icon(
      onPressed: _copy,
      style: TextButton.styleFrom(
        foregroundColor: widget.color ?? context.colors.ink,
        padding: const EdgeInsets.symmetric(horizontal: 14),
      ),
      icon: Icon(_copied ? Icons.check : Icons.copy_outlined, size: 17),
      label: Text(_copied ? 'Copied' : 'Copy'),
    );
  }
}

class CommandBlock extends StatelessWidget {
  final String command;

  const CommandBlock({super.key, required this.command});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      decoration: BoxDecoration(
        color: c.term,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: c.termLine),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
            child: SelectableText(command, style: AppTheme.mono(color: c.termInk, height: 1.6)),
          ),
          Container(
            decoration: BoxDecoration(border: Border(top: BorderSide(color: c.termLine))),
            padding: const EdgeInsets.only(left: 14),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    mayChangeSystem(command) ? 'Changes the live system. Read it before you run it.' : '',
                    style: TextStyle(fontSize: 13, height: 1.35, color: c.termFaint),
                  ),
                ),
                CopyButton(text: command, color: c.termInk),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class StepView extends StatelessWidget {
  final MitigationStep step;
  final String? doneBy;
  final bool saving;
  final VoidCallback? onDone;
  final ValueChanged<Citation>? onSource;

  const StepView({super.key, required this.step, this.doneBy, this.saving = false, this.onDone, this.onSource});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final done = doneBy != null;
    final citation = step.citation;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 30,
              height: 30,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: done ? c.goodSolid : null,
                border: Border.all(color: done ? c.goodSolid : c.lineStrong),
              ),
              child: done
                  ? const Icon(Icons.check, size: 17, color: Colors.white, semanticLabel: 'Done')
                  : Text('${step.stepNumber}', style: context.strong.copyWith(fontSize: 13)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Text(step.action, style: done ? context.soft : context.body),
              ),
            ),
          ],
        ),
        if (step.command.isNotEmpty) ...[const SizedBox(height: 12), CommandBlock(command: step.command)],
        if (citation != null)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: onSource == null ? null : () => onSource!(citation),
              style: TextButton.styleFrom(
                disabledForegroundColor: c.inkSoft,
                padding: EdgeInsets.zero,
                textStyle: context.small,
                alignment: Alignment.centerLeft,
              ),
              icon: const Icon(Icons.description_outlined, size: 16),
              label: Text('${citation.sourceFile}, ${citation.sectionTitle}'),
            ),
          ),
        if (done)
          Text('Done by $doneBy', style: context.small)
        else if (onDone != null) ...[
          const SizedBox(height: 4),
          OutlinedButton(
            onPressed: saving ? null : onDone,
            child: saving ? const Spinner() : const Text('Mark as done'),
          ),
        ],
      ],
    );
  }
}

class Spinner extends StatelessWidget {
  final double size;

  const Spinner({super.key, this.size = 18});

  @override
  Widget build(BuildContext context) =>
      SizedBox.square(dimension: size, child: const CircularProgressIndicator(strokeWidth: 2));
}

class ErrorNote extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;

  const ErrorNote(this.message, {super.key, this.onRetry});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: c.badSoft,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: c.badLine),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(message, style: context.body.copyWith(color: c.bad)),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
            ],
          ],
        ),
      ),
    );
  }
}

class NoRunbookNote extends StatelessWidget {
  const NoRunbookNote({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: c.warnSoft,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.warnLine),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('No runbook covers this', style: context.strong.copyWith(color: c.warn, fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Text(
            'TraceLine shows no commands when it cannot find them in your runbooks. You can add a runbook in the web app.',
            style: context.soft,
          ),
        ],
      ),
    );
  }
}

class EmptyNote extends StatelessWidget {
  final String title;
  final String message;
  final Widget? action;

  const EmptyNote({super.key, required this.title, required this.message, this.action});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 16),
      child: Column(
        children: [
          Text(title, textAlign: TextAlign.center, style: context.sectionTitle),
          const SizedBox(height: 8),
          Text(message, textAlign: TextAlign.center, style: context.soft),
          if (action != null) ...[const SizedBox(height: 20), action!],
        ],
      ),
    );
  }
}

class Segmented<T> extends StatelessWidget {
  final T value;
  final Map<T, String> options;
  final ValueChanged<T> onChanged;

  const Segmented({super.key, required this.value, required this.options, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(10)),
      child: Row(
        children: [
          for (final MapEntry(:key, value: label) in options.entries)
            Expanded(
              child: Semantics(
                button: true,
                selected: key == value,
                child: Material(
                  color: key == value ? c.surface : Colors.transparent,
                  borderRadius: BorderRadius.circular(7),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(7),
                    onTap: () => onChanged(key),
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 40),
                      alignment: Alignment.center,
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                      child: Text(
                        label,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w500,
                          color: key == value ? c.ink : c.inkSoft,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Explains a long wait. The free server sleeps when nobody uses it.
class WaitHint extends StatefulWidget {
  const WaitHint({super.key});

  @override
  State<WaitHint> createState() => _WaitHintState();
}

class _WaitHintState extends State<WaitHint> {
  bool _slow = false;
  late final Timer _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(seconds: 5), () => setState(() => _slow = true));
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _slow
      ? Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text(
            'Waking the server up. This can take a minute.',
            textAlign: TextAlign.center,
            style: context.small,
          ),
        )
      : const SizedBox.shrink();
}

/// Runs [task] on a timer, but only while the app is open on this screen.
class Poller extends StatefulWidget {
  final Duration every;
  final bool active;
  final Future<void> Function() task;
  final Widget child;

  const Poller({super.key, required this.every, required this.task, required this.child, this.active = true});

  @override
  State<Poller> createState() => _PollerState();
}

class _PollerState extends State<Poller> with WidgetsBindingObserver {
  late final Timer _timer;
  bool _inFront = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(widget.every, (_) => _run());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _inFront = state == AppLifecycleState.resumed;
    _run();
  }

  void _run() {
    if (!mounted || !_inFront || !widget.active) return;
    if (ModalRoute.of(context)?.isCurrent == false) return;
    widget.task();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

MarkdownStyleSheet markdownStyle(BuildContext context) {
  final c = context.colors;
  final heading = context.sectionTitle;
  return MarkdownStyleSheet(
    p: context.soft,
    listBullet: context.soft,
    strong: TextStyle(fontWeight: FontWeight.w600, color: c.ink),
    h1: heading.copyWith(fontSize: 20),
    h2: heading,
    h3: heading.copyWith(fontSize: 16),
    h1Padding: const EdgeInsets.only(top: 8),
    h2Padding: const EdgeInsets.only(top: 12),
    h3Padding: const EdgeInsets.only(top: 8),
    code: AppTheme.mono(color: c.ink, height: 1.55).copyWith(backgroundColor: Colors.transparent),
    codeblockPadding: const EdgeInsets.all(12),
    codeblockDecoration: BoxDecoration(
      color: c.surface,
      borderRadius: BorderRadius.circular(8),
      border: Border.all(color: c.line),
    ),
    blockquoteDecoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(8)),
    tableHead: context.strong,
    tableBody: context.soft,
    tableBorder: TableBorder.all(color: c.line),
    horizontalRuleDecoration: BoxDecoration(border: Border(top: BorderSide(color: c.line))),
  );
}
