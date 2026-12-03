import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:traceline_mobile/models/models.dart';
import 'package:traceline_mobile/screens/login_screen.dart';
import 'package:traceline_mobile/state/auth_controller.dart';
import 'package:traceline_mobile/theme/app_theme.dart';
import 'package:traceline_mobile/widgets/shared_widgets.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
    SharedPreferences.setMockInitialValues({});
  });

  test('TriageResponse and IncidentDetail parse JSON accurately', () {
    final triage = TriageResponse.fromJson({
      'incident': {
        'id': 'inc-1',
        'title': 'PostgreSQL Pool Exhaustion',
        'service_name': 'postgres-primary',
        'severity': 'SEV-1',
        'status': 'OPEN',
        'detected_at': '2026-12-01T10:00:00Z',
      },
      'mitigation': {
        'runbook_found': true,
        'summary': 'Terminate idle sessions.',
        'steps': [
          {
            'step_number': 1,
            'action': 'Inspect active connections',
            'command': 'SELECT count(*) FROM pg_stat_activity;',
            'citation': {
              'source_file': 'postgres-runbook.md',
              'section_title': 'Pool Saturation',
              'similarity': 0.89,
            },
          },
        ],
      },
    });

    expect(triage.incident.severity, 'SEV-1');
    expect(triage.mitigation.runbookFound, isTrue);
    expect(triage.mitigation.steps.length, 1);
    expect(triage.mitigation.steps.first.citation?.sourceFile, 'postgres-runbook.md');

    final detail = IncidentDetail.fromJson({
      'id': 'inc-1',
      'title': 'PostgreSQL Pool Exhaustion',
      'service_name': 'postgres-primary',
      'severity': 'SEV-1',
      'status': 'RESOLVED',
      'mttr_minutes': 12.5,
      'sla_breached': false,
      'detected_at': '2026-12-01T10:00:00Z',
      'mitigation_json': {'runbook_found': false, 'summary': '', 'steps': []},
      'events': [
        {
          'id': 'ev-1',
          'incident_id': 'inc-1',
          'author_email': 'sre@traceline.dev',
          'note': 'Killed idle backends',
          'created_at': '2026-12-01T10:05:00Z',
        }
      ],
    });

    expect(detail.status, 'RESOLVED');
    expect(detail.mttrMinutes, 12.5);
    expect(detail.events.length, 1);
    expect(detail.events.first.note, 'Killed idle backends');
  });

  testWidgets('LoginScreen renders Sign In, Sign Up, and Demo button', (tester) async {
    final controller = AuthController();
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: LoginScreen(controller: controller),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('TraceLine'), findsOneWidget);
    expect(find.text('Sign In'), findsNWidgets(2));
    expect(find.text('Sign Up'), findsOneWidget);
    expect(find.text('Launch Demo Workspace'), findsOneWidget);
  });

  testWidgets('SeverityBadge and MitigationStepCard render citation and command', (tester) async {
    const step = MitigationStep(
      stepNumber: 1,
      action: 'Check Redis memory usage',
      command: 'redis-cli INFO memory',
      citation: Citation(
        sourceFile: 'redis-cache-runbook.md',
        sectionTitle: 'OOM Mitigation',
        similarity: 0.91,
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Scaffold(
          body: Column(
            children: [
              SeverityBadge(severity: 'SEV-1'),
              MitigationStepCard(step: step),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('SEV-1'), findsOneWidget);
    expect(find.text('Check Redis memory usage'), findsOneWidget);
    expect(find.text('redis-cache-runbook.md > OOM Mitigation'), findsOneWidget);
    expect(find.text('redis-cli INFO memory'), findsOneWidget);
  });
}
