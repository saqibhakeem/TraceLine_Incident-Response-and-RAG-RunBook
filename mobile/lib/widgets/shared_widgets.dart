import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/models.dart';
import '../theme/app_theme.dart';

class SeverityBadge extends StatelessWidget {
  final String severity;

  const SeverityBadge({super.key, required this.severity});

  @override
  Widget build(BuildContext context) {
    final colors = SeverityColors.forSeverity(severity);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: colors.bg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: colors.border),
      ),
      child: Text(
        severity,
        style: AppTheme.mono(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: colors.text,
        ),
      ),
    );
  }
}

class StatusBadge extends StatelessWidget {
  final String status;

  const StatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final isResolved = status.toUpperCase() == 'RESOLVED';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: isResolved ? AppColors.resolvedBg : AppColors.sev3Bg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(
          color: isResolved ? AppColors.resolvedBorder : AppColors.sev3Border,
        ),
      ),
      child: Text(
        status.toUpperCase(),
        style: AppTheme.mono(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: isResolved ? AppColors.resolvedText : AppColors.sev3Text,
        ),
      ),
    );
  }
}

class CitationPill extends StatelessWidget {
  final Citation citation;

  const CitationPill({super.key, required this.citation});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.blueBg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: AppColors.blueBorder),
      ),
      child: Text(
        '${citation.sourceFile} > ${citation.sectionTitle}',
        style: AppTheme.mono(
          fontSize: 11,
          fontWeight: FontWeight.w500,
          color: AppColors.blueText,
        ),
      ),
    );
  }
}

class CommandBlock extends StatefulWidget {
  final String command;

  const CommandBlock({super.key, required this.command});

  @override
  State<CommandBlock> createState() => _CommandBlockState();
}

class _CommandBlockState extends State<CommandBlock> {
  bool _copied = false;

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.command));
    if (!mounted) return;
    setState(() => _copied = true);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.obsidian,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.obsidianBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SelectableText(
              widget.command,
              style: AppTheme.mono(
                fontSize: 12,
                color: AppColors.canvas,
                height: 1.5,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerRight,
            child: InkWell(
              onTap: _copy,
              borderRadius: BorderRadius.circular(6),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: AppColors.obsidianBorder,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: const Color(0xFF3F3F46)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _copied ? Icons.check : Icons.copy,
                      size: 13,
                      color: _copied ? const Color(0xFF34D399) : AppColors.canvas,
                    ),
                    const SizedBox(width: 5),
                    Text(
                      _copied ? 'Copied' : 'Copy',
                      style: AppTheme.mono(
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                        color: _copied
                            ? const Color(0xFF34D399)
                            : AppColors.canvas,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class MitigationStepCard extends StatelessWidget {
  final MitigationStep step;

  const MitigationStepCard({super.key, required this.step});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 22,
                height: 22,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  color: AppColors.obsidian,
                  shape: BoxShape.circle,
                ),
                child: Text(
                  '${step.stepNumber}',
                  style: AppTheme.mono(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  step.action,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppColors.inkPrimary,
                    height: 1.4,
                  ),
                ),
              ),
            ],
          ),
          if (step.citation != null) ...[
            const SizedBox(height: 10),
            CitationPill(citation: step.citation!),
          ],
          if (step.command.isNotEmpty) ...[
            const SizedBox(height: 10),
            CommandBlock(command: step.command),
          ],
        ],
      ),
    );
  }
}
