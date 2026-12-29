import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:traceline_mobile/models/models.dart';
import 'package:traceline_mobile/services/api_client.dart';
import 'package:traceline_mobile/util/steps.dart';
import 'package:traceline_mobile/util/time.dart';

IncidentEvent _event(String note, String email) =>
    IncidentEvent(id: '1', incidentId: '1', authorEmail: email, note: note, createdAt: '');

ApiClient _api(String body, [int status = 200]) =>
    ApiClient(baseUrl: 'http://test', httpClient: MockClient((_) async => http.Response(body, status)));

void main() {
  test('time is short and readable', () async {
    expect(span(const Duration(seconds: 45)), '45s');
    expect(span(const Duration(minutes: 6, seconds: 5)), '6m 05s');
    expect(span(const Duration(hours: 3, minutes: 5)), '3h 05m');
    expect(span(const Duration(days: 2, hours: 4)), '2d 4h');
    expect(minutesSpan(0.4), 'Under 1m');
    expect(minutesSpan(60), '1h');
    expect(minutesSpan(95), '1h 35m');
    expect(timeAgo('2026-12-30T10:00:00Z', now: DateTime.utc(2026, 12, 30, 12, 30)), '2h ago');
  });

  test('finished steps are read from the timeline, also when the web app wrote them', () async {
    const step = MitigationStep(stepNumber: 2, action: 'End idle sessions', command: '');
    final done = stepsDone([
      _event('Step 1 done: Look', 'sara@x.dev'),
      _event(doneNote(step), 'ali@x.dev'),
      _event('Step 3 failed', 'a@x.dev'),
    ]);
    expect(done.keys.toList(), [1, 2]);
    expect(done[2], 'ali');
    expect(authorName('scribe@traceline.dev'), 'TraceLine');
  });

  test('commands that may change a system get a warning', () async {
    expect(mayChangeSystem('SELECT pg_terminate_backend(pid) FROM pg_stat_activity'), true);
    expect(mayChangeSystem('redis-cli FLUSHALL'), true);
    expect(mayChangeSystem('systemctl restart app'), true);
    expect(mayChangeSystem('SELECT state, count(*) FROM pg_stat_activity GROUP BY state;'), false);
    expect(mayChangeSystem('redis-cli info memory'), false);
  });

  test('the stored header line is removed from runbook sections', () async {
    final chunk = DocumentChunk.fromJson({
      'section_title': 'Diagnostics',
      'content': 'Service: redis | Doc: r.md | Section: Diagnostics\n\nCheck memory',
    });
    expect(chunk.content, 'Check memory');
  });

  test('triage reports each agent and returns the incident', () async {
    final agents = <String>[];
    final events = [
      {'type': 'trace', 'trace': {'agent': 'TriageAgent'}},
      {'type': 'trace', 'trace': {'agent': 'ResearcherAgent'}},
      {'type': 'result', 'data': {'incident': {'id': 'i1'}, 'mitigation': <String, dynamic>{}}},
    ];
    final body = ': still working\n\n${events.map((e) => 'data: ${jsonEncode(e)}\n\n').join()}';
    final result = await _api(body).triageIncident(rawLog: 'error', onAgent: agents.add);
    expect(agents, ['TriageAgent', 'ResearcherAgent']);
    expect(result.incident.id, 'i1');
  });

  test('triage errors are clear', () async {
    Future<void> check(ApiClient api, String text) => expectLater(
          api.triageIncident(rawLog: 'x'),
          throwsA(isA<ApiException>().having((e) => e.message.contains(text), 'message', true)),
        );
    await check(_api('data: {"type":"error","detail":"Daily limit reached"}\n\n'), 'Daily limit');
    await check(_api(': still working\n\n'), 'connection dropped');
    await check(_api('{"detail":"Too many requests"}', 429), 'Too many');
  });
}
