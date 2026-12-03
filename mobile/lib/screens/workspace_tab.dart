import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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

  @override
  Widget build(BuildContext context) {
    final team = widget.controller.activeTeam;
    final stats = team?.stats;

    return SingleChildScrollView(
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
