import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/models.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';

class WorkspaceTab extends StatefulWidget {
  final AuthController controller;

  const WorkspaceTab({super.key, required this.controller});

  @override
  State<WorkspaceTab> createState() => _WorkspaceTabState();
}

class _WorkspaceTabState extends State<WorkspaceTab> {
  bool _copied = false;
  late final TextEditingController _apiCtrl;

  @override
  void initState() {
    super.initState();
    _apiCtrl = TextEditingController(text: widget.controller.apiBaseUrl);
  }

  @override
  void dispose() {
    _apiCtrl.dispose();
    super.dispose();
  }

  Future<void> _copyInvite(String code) async {
    await Clipboard.setData(ClipboardData(text: code));
    if (!mounted) return;
    setState(() => _copied = true);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  String _initials(TeamMember m) {
    final source = m.displayName.trim().isNotEmpty ? m.displayName.trim() : m.email;
    final parts = source.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length >= 2) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    }
    return source.length >= 2
        ? source.substring(0, 2).toUpperCase()
        : source.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final team = widget.controller.activeTeam;
    final stats = team?.stats;
    final members = widget.controller.members;

    return RefreshIndicator(
      onRefresh: () async {
        await Future.wait([
          widget.controller.refreshTeamStats(),
          widget.controller.refreshMembers(),
        ]);
      },
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Active Team Workspace',
                    style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    team?.teamName ?? 'Unknown Team',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Text(
                        'Invite Code: ',
                        style: TextStyle(fontSize: 12, color: AppColors.inkSecondary),
                      ),
                      InkWell(
                        onTap: team == null ? null : () => _copyInvite(team.inviteCode),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.mutedSurface,
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                team?.inviteCode ?? '--',
                                style: AppTheme.mono(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              const SizedBox(width: 6),
                              Icon(
                                _copied ? Icons.check : Icons.copy,
                                size: 13,
                                color: _copied
                                    ? AppColors.resolvedText
                                    : AppColors.inkMuted,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Signed in as ${widget.controller.userEmail ?? ''}',
                    style: const TextStyle(fontSize: 12, color: AppColors.inkMuted),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
              childAspectRatio: 1.9,
              children: [
                _StatCard(label: 'Services', value: '${stats?.servicesCount ?? 0}'),
                _StatCard(label: 'Runbooks', value: '${stats?.documentsCount ?? 0}'),
                _StatCard(label: 'Open Incidents', value: '${stats?.openIncidents ?? 0}'),
                _StatCard(
                  label: 'Avg MTTR',
                  value: '${stats?.avgMttrMinutes.toStringAsFixed(1) ?? '0.0'}m',
                ),
              ],
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Team Members',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                      Text(
                        '${members.isNotEmpty ? members.length : (team?.memberCount ?? 1)} total',
                        style: AppTheme.mono(
                          fontSize: 11,
                          color: AppColors.inkMuted,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (members.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Text(
                        'Pull down to refresh team roster.',
                        style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
                      ),
                    )
                  else
                    ...members.asMap().entries.map((entry) {
                      final idx = entry.key;
                      final m = entry.value;
                      final isLeader = m.role == 'leader';
                      return Container(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        decoration: BoxDecoration(
                          border: idx == 0
                              ? null
                              : const Border(
                                  top: BorderSide(color: AppColors.border),
                                ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 34,
                              height: 34,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: AppColors.mutedSurface,
                                shape: BoxShape.circle,
                                border: Border.all(color: AppColors.border),
                              ),
                              child: Text(
                                _initials(m),
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkPrimary,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Flexible(
                                        child: Text(
                                          m.displayName,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: AppColors.inkPrimary,
                                          ),
                                        ),
                                      ),
                                      if (m.isCurrentUser) ...[
                                        const SizedBox(width: 4),
                                        const Text(
                                          '(You)',
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: AppColors.inkMuted,
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    m.email,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTheme.mono(
                                      fontSize: 11,
                                      color: AppColors.inkSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: isLeader
                                    ? AppColors.sev3Bg
                                    : AppColors.mutedSurface,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(
                                  color: isLeader
                                      ? AppColors.sev3Border
                                      : AppColors.border,
                                ),
                              ),
                              child: Text(
                                isLeader ? 'Leader' : 'Member',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w500,
                                  color: isLeader
                                      ? AppColors.sev3Text
                                      : AppColors.inkSecondary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'API Server Endpoint',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _apiCtrl,
                    style: AppTheme.mono(fontSize: 12),
                    decoration: const InputDecoration(
                      hintText: 'http://192.168.1.10:8000/api/v1',
                    ),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: () async {
                      await widget.controller.updateApiBaseUrl(_apiCtrl.text);
                      await widget.controller.refreshTeam();
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('API endpoint updated')),
                      );
                    },
                    child: const Text('Save & Sync'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            OutlinedButton.icon(
              onPressed: () => widget.controller.signOut(),
              icon: const Icon(Icons.logout, size: 16, color: AppColors.sev1Text),
              label: const Text(
                'Sign Out',
                style: TextStyle(color: AppColors.sev1Text),
              ),
              style: OutlinedButton.styleFrom(
                side: const BorderSide(color: AppColors.sev1Border),
                backgroundColor: AppColors.sev1Bg,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;

  const _StatCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 11, color: AppColors.inkMuted),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: AppTheme.mono(
              fontSize: 20,
              fontWeight: FontWeight.w600,
              color: AppColors.inkPrimary,
            ),
          ),
        ],
      ),
    );
  }
}
