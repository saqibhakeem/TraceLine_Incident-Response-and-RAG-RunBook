import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:traceline_mobile/screens/home_shell.dart';
import 'package:traceline_mobile/screens/login_screen.dart';
import 'package:traceline_mobile/services/api_client.dart';
import 'package:traceline_mobile/state/auth_controller.dart';
import 'package:traceline_mobile/state/theme_controller.dart';
import 'package:traceline_mobile/theme/app_theme.dart';

/// A small server that remembers notes and the resolved state.
http.Client _server() {
  final started = DateTime.now().toUtc().subtract(const Duration(minutes: 6)).toIso8601String();
  final events = <Map<String, dynamic>>[
    {'id': 'e1', 'incident_id': 'i1', 'author_email': 'sara@x.dev', 'note': 'Incident detected', 'created_at': started},
  ];
  var resolved = false;

  Map<String, dynamic> incident() => {
        'id': 'i1',
        'title': 'PostgreSQL connection slots are full',
        'service_id': 's1',
        'service_name': 'postgres-primary',
        'severity': 'SEV-1',
        'status': resolved ? 'RESOLVED' : 'OPEN',
        'detected_at': started,
        'mttr_minutes': resolved ? 6.0 : null,
        'sla_breached': resolved ? false : null,
      };

  return MockClient((request) async {
    final path = request.url.path;
    final body = request.body.isEmpty ? const <String, dynamic>{} : jsonDecode(request.body) as Map<String, dynamic>;
    Object data;
    switch (path) {
      case '/auth/signin':
        data = {
          'access_token': 't',
          'refresh_token': 'r',
          'user': {'id': 'u1', 'email': 'ali@x.dev'},
        };
      case '/teams/me':
        data = {
          'team_id': 't1',
          'team_name': 'Payments on-call',
          'invite_code': 'PAY-7K2M-Q9XD',
          'stats': <String, dynamic>{},
        };
      case '/teams/me/members':
        data = [
          {'user_id': 'u1', 'email': 'ali@x.dev', 'display_name': 'Ali', 'role': 'leader', 'is_current_user': true},
        ];
      case '/services':
        data = [
          {'id': 's1', 'name': 'postgres-primary', 'sla_minutes': 15},
          {'id': 's2', 'name': 'kafka-ingest', 'sla_minutes': 30},
        ];
      case '/documents':
        data = [
          {'id': 'd1', 'service_id': 's1', 'file_name': 'postgres-runbook.md', 'doc_type': 'runbook', 'chunk_count': 1},
        ];
      case '/documents/d1/chunks':
        data = [
          {'section_title': 'Diagnostics', 'content': 'Check the **pool**\n\n```sql\nSELECT 1;\n```'},
        ];
      case '/incidents':
        data = [incident()];
      case '/incidents/i1':
        data = {
          ...incident(),
          'raw_log': 'FATAL: remaining connection slots are reserved',
          'triage_json': {'root_cause_hypothesis': 'Idle sessions hold every connection'},
          'postmortem_md': resolved ? '# Report\n\nThe pool was full.' : null,
          'mitigation_json': {
            'runbook_found': true,
            'summary': 'End the idle sessions.',
            'steps': [
              {
                'step_number': 1,
                'action': 'End idle sessions',
                'command': "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction';",
                'citation': {
                  'source_file': 'postgres-runbook.md',
                  'section_title': 'Diagnostics',
                  'similarity': 0.9,
                },
              },
            ],
          },
          'events': events,
        };
      case '/incidents/i1/events':
        final event = <String, dynamic>{
          'id': 'e${events.length + 1}',
          'incident_id': 'i1',
          'author_email': 'ali@x.dev',
          'note': body['note'],
          'created_at': started,
        };
        events.add(event);
        data = event;
      case '/incidents/i1/resolve':
        resolved = true;
        data = {
          'incident_id': 'i1',
          'status': 'RESOLVED',
          'mttr_minutes': 6.0,
          'sla_breached': false,
          'postmortem_md': '',
          'indexed_chunks': 1,
        };
      case '/incidents/triage/stream':
        final event = {
          'type': 'result',
          'data': {'incident': incident()},
        };
        return http.Response('data: ${jsonEncode(event)}\n\n', 200);
      default:
        return http.Response('{"detail":"Not found: $path"}', 404);
    }
    return http.Response(jsonEncode(data), 200);
  });
}

void main() {
  setUpAll(() => GoogleFonts.config.allowRuntimeFetching = false);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  // Not pumpAndSettle: a loading spinner never settles
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await settle(tester);
    await tester.tap(finder);
    await settle(tester);
  }

  Future<void> open(WidgetTester tester, ThemeData theme) async {
    // Tall enough to build the whole list, because lists skip what is off screen
    tester.view.physicalSize = const Size(390, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final controller = AuthController(apiClient: ApiClient(baseUrl: 'http://test', httpClient: _server()));
    await controller.signIn('ali@x.dev', 'Password123!');
    await tester.pumpWidget(
      MaterialApp(
        theme: theme,
        home: ListenableBuilder(
          listenable: controller,
          builder: (_, _) => HomeShell(controller: controller, theme: ThemeController()),
        ),
      ),
    );
    await settle(tester);
  }

  testWidgets('sign-in screen shows its choices', (tester) async {
    await tester.pumpWidget(MaterialApp(theme: AppTheme.light(), home: LoginScreen(controller: AuthController())));
    await settle(tester);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
    await tap(tester, find.text('Create an account'));
    expect(find.text('Create account'), findsOneWidget);
  });

  for (final (name, theme) in [('light', AppTheme.light), ('dark', AppTheme.dark)]) {
    testWidgets('an incident can be worked and resolved ($name)', (tester) async {
      await open(tester, theme());
      await tap(tester, find.text('PostgreSQL connection slots are full'));
      expect(find.text('Idle sessions hold every connection'), findsOneWidget);
      expect(find.textContaining('left to meet the target'), findsOneWidget);
      expect(find.text('Changes the live system. Read it before you run it.'), findsOneWidget);

      await tap(tester, find.text('Mark as done'));
      expect(find.text('Done by ali'), findsOneWidget);

      await tap(tester, find.text('postgres-runbook.md, Diagnostics'));
      expect(find.text('Diagnostics'), findsOneWidget);
      await tester.pageBack();
      await settle(tester);

      await tap(tester, find.text('Resolve incident'));
      expect(find.text('What fixed it?'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField).first, 'A nightly job left sessions open');
      await tap(tester, find.widgetWithText(ElevatedButton, 'Resolve incident'));
      expect(find.text('Target met'), findsOneWidget);
      expect(find.text('Post-mortem'), findsOneWidget);
    });

    testWidgets('triage opens the new incident, and the other tabs load ($name)', (tester) async {
      await open(tester, theme());
      await tap(tester, find.text('Runbooks').last);
      expect(find.text('No runbook yet'), findsOneWidget);
      await tap(tester, find.text('Team'));
      expect(find.text('PAY-7K2M-Q9XD'), findsOneWidget);
      await tap(tester, find.text('Triage'));
      await tap(tester, find.text('Postgres connections full'));
      await tap(tester, find.text('Find the fix'));
      // Closing the live stream needs real time, which the test clock never gives it
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
      await settle(tester);
      expect(find.text('What to do'), findsOneWidget);
    });
  }
}
