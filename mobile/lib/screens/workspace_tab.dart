import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../state/theme_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';

class WorkspaceTab extends StatelessWidget {
  final AuthController controller;
  final ThemeController theme;

  const WorkspaceTab({super.key, required this.controller, required this.theme});

  Future<void> _refresh() async {
    await Future.wait([controller.refreshTeamStats(), controller.refreshMembers()]);
  }

  Future<void> _signOut(BuildContext context) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: context.colors.surface,
        title: Text('Sign out?', style: context.sectionTitle),
        content: Text('Your team, incidents and runbooks stay as they are.', style: context.soft),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('Sign out')),
        ],
      ),
    );
    if (sure == true) await controller.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final team = controller.activeTeam;
    final members = controller.members;

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        children: [
          Text(team?.teamName ?? '', style: context.pageTitle),
          const SizedBox(height: 4),
          Text('Signed in as ${controller.userEmail ?? ''}', style: context.soft),
          const SizedBox(height: 28),
          Text('Invite someone', style: context.sectionTitle),
          const SizedBox(height: 4),
          Text('Anyone with this code can join and read your runbooks and incidents.', style: context.soft),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.only(left: 16, top: 4, bottom: 4),
            decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(10)),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    team?.inviteCode ?? '',
                    style: AppTheme.mono(fontSize: 16, fontWeight: FontWeight.w500, color: c.ink),
                  ),
                ),
                CopyButton(text: team?.inviteCode ?? ''),
              ],
            ),
          ),
          const SizedBox(height: 28),
          Text('Members', style: context.sectionTitle),
          const SizedBox(height: 6),
          for (final (index, member) in members.indexed) ...[
            if (index > 0) const Divider(),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          member.isCurrentUser ? '${member.displayName} (you)' : member.displayName,
                          style: context.strong,
                        ),
                        Text(member.email, style: context.small),
                      ],
                    ),
                  ),
                  if (member.role == 'leader') Text('Leader', style: context.small),
                ],
              ),
            ),
          ],
          const SizedBox(height: 28),
          Text('Appearance', style: context.sectionTitle),
          const SizedBox(height: 12),
          ListenableBuilder(
            listenable: theme,
            builder: (context, _) => Segmented<ThemeMode>(
              value: theme.mode,
              options: const {ThemeMode.system: 'Phone setting', ThemeMode.light: 'Light', ThemeMode.dark: 'Dark'},
              onChanged: theme.choose,
            ),
          ),
          const SizedBox(height: 32),
          OutlinedButton(onPressed: () => _signOut(context), child: const Text('Sign out')),
        ],
      ),
    );
  }
}
