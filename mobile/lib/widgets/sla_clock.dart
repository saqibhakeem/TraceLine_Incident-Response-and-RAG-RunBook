import 'dart:async';
import 'package:flutter/material.dart';
import '../theme/app_theme.dart';
import '../util/time.dart';

/// Rebuilds every second while [active].
class Ticking extends StatefulWidget {
  final bool active;
  final Widget Function(BuildContext context, DateTime now) builder;

  const Ticking({super.key, required this.active, required this.builder});

  @override
  State<Ticking> createState() => _TickingState();
}

class _TickingState extends State<Ticking> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _setTimer();
  }

  @override
  void didUpdateWidget(Ticking oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active != widget.active) _setTimer();
  }

  void _setTimer() {
    _timer?.cancel();
    _timer = widget.active ? Timer.periodic(const Duration(seconds: 1), (_) => setState(() {})) : null;
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, DateTime.now());
}

/// Time since detection against the service target. This is the number that matters during an outage.
class SlaClock extends StatelessWidget {
  final bool isOpen;
  final String detectedAt;
  final double? mttrMinutes;
  final bool? breached;
  final int targetMinutes;

  const SlaClock({
    super.key,
    required this.isOpen,
    required this.detectedAt,
    required this.targetMinutes,
    this.mttrMinutes,
    this.breached,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Ticking(
      active: isOpen,
      builder: (context, now) {
        final target = Duration(minutes: targetMinutes);
        final started = DateTime.tryParse(detectedAt) ?? now;
        final elapsed = isOpen ? now.difference(started) : Duration(seconds: ((mttrMinutes ?? 0) * 60).round());
        final used = elapsed.inSeconds / (target.inSeconds == 0 ? 1 : target.inSeconds);
        final late = isOpen ? used >= 1 : breached == true;
        final (bar, number) = late
            ? (c.badSolid, c.bad)
            : isOpen && used >= 0.7
                ? (c.warnSolid, c.warn)
                : (c.goodSolid, c.ink);
        final status = isOpen
            ? late
                ? 'Past the target by ${span(elapsed - target)}'
                : '${span(target - elapsed)} left to meet the target'
            : late
                ? 'Target missed'
                : 'Target met';

        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: c.line),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.end,
                spacing: 8,
                children: [
                  Text(
                    isOpen ? span(elapsed) : minutesSpan(mttrMinutes ?? 0),
                    style: TextStyle(
                      fontSize: 34,
                      height: 1.2,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.8,
                      color: number,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Text(isOpen ? 'since it started' : 'to resolve', style: context.soft),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: used.clamp(0.01, 1.0).toDouble(),
                  minHeight: 8,
                  color: bar,
                  backgroundColor: c.sunken,
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 12,
                children: [
                  Text(status, style: context.strong.copyWith(color: late ? c.bad : c.inkSoft)),
                  Text('Target ${minutesSpan(targetMinutes.toDouble())}', style: context.small),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

/// One-line version for lists.
class SlaNote extends StatelessWidget {
  final bool isOpen;
  final String detectedAt;
  final double? mttrMinutes;
  final bool? breached;
  final int targetMinutes;

  const SlaNote({
    super.key,
    required this.isOpen,
    required this.detectedAt,
    required this.targetMinutes,
    this.mttrMinutes,
    this.breached,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    if (!isOpen) {
      final minutes = mttrMinutes;
      final text = minutes == null ? 'Resolved' : 'Fixed in ${minutesSpan(minutes).replaceFirst('U', 'u')}';
      return Text(
        breached == true ? '$text, target missed' : text,
        style: context.small.copyWith(color: breached == true ? c.bad : null),
      );
    }
    return Ticking(
      active: true,
      builder: (context, now) {
        final left = Duration(minutes: targetMinutes) - now.difference(DateTime.tryParse(detectedAt) ?? now);
        final color = left.isNegative
            ? c.bad
            : left.inSeconds < targetMinutes * 18
                ? c.warn
                : c.inkSoft;
        return Text(
          left.isNegative ? '${span(-left)} over target' : '${span(left)} left',
          style: context.small.copyWith(
            color: color,
            fontWeight: FontWeight.w600,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        );
      },
    );
  }
}
