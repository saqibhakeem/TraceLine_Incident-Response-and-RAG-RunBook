String _two(int n) => n.toString().padLeft(2, '0');

/// 45s, 6m 12s, 3h 05m, 2d 4h
String span(Duration duration) {
  final d = duration.isNegative ? Duration.zero : duration;
  if (d.inMinutes < 1) return '${d.inSeconds}s';
  if (d.inHours < 1) return '${d.inMinutes}m ${_two(d.inSeconds % 60)}s';
  if (d.inDays < 1) return '${d.inHours}h ${_two(d.inMinutes % 60)}m';
  return '${d.inDays}d ${d.inHours % 24}h';
}

/// Whole minutes: Under 1m, 15m, 1h, 1h 30m
String minutesSpan(double minutes) {
  if (minutes < 1) return 'Under 1m';
  final total = minutes.round();
  if (total < 60) return '${total}m';
  if (total < 1440) return total % 60 == 0 ? '${total ~/ 60}h' : '${total ~/ 60}h ${_two(total % 60)}m';
  return '${total ~/ 1440}d ${(total % 1440) ~/ 60}h';
}

String timeAgo(String iso, {DateTime? now}) {
  final date = DateTime.tryParse(iso);
  if (date == null) return '';
  final d = (now ?? DateTime.now()).difference(date);
  if (d.inMinutes < 1) return 'just now';
  if (d.inHours < 1) return '${d.inMinutes}m ago';
  if (d.inDays < 1) return '${d.inHours}h ago';
  if (d.inDays < 7) return '${d.inDays}d ago';
  final local = date.toLocal();
  return '${local.day}/${local.month}/${local.year}';
}

String clockTime(String iso) {
  final date = DateTime.tryParse(iso)?.toLocal();
  if (date == null) return '';
  final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
  return '$hour:${_two(date.minute)} ${date.hour < 12 ? 'AM' : 'PM'}';
}
