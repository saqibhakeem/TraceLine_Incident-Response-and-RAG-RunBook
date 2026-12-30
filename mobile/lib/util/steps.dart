import '../models/models.dart';

/// Finished steps are ordinary timeline notes, so the web app and the whole team see them.
final _done = RegExp(r'^Step (\d+) done: ');

/// Words that change a system. Used only to add a warning, never to call a command safe.
final _changes = RegExp(
  r'\b(drop|truncate|delete|update|alter|flush\w*|terminate|pg_terminate_backend|cancel|kill|restart|reload|stop|rm|del|purge|shutdown|failover|takeover|scale|rollout|replay|resend|config set)\b|\s-R\b',
  caseSensitive: false,
);

String doneNote(MitigationStep step) {
  final note = 'Step ${step.stepNumber} done: ${step.action}';
  return note.length > 4000 ? note.substring(0, 4000) : note;
}

/// Step number to the name of the person who finished it.
Map<int, String> stepsDone(List<IncidentEvent> events) {
  final done = <int, String>{};
  for (final event in events) {
    final match = _done.firstMatch(event.note);
    if (match != null) done[int.parse(match.group(1)!)] = authorName(event.authorEmail);
  }
  return done;
}

bool mayChangeSystem(String command) => _changes.hasMatch(command);

String authorName(String email) => email.endsWith('@traceline.dev') ? 'TraceLine' : email.split('@').first;
