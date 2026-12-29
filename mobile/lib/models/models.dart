class TeamStats {
  final int servicesCount;
  final int documentsCount;
  final int openIncidents;
  final double avgMttrMinutes;

  const TeamStats({
    required this.servicesCount,
    required this.documentsCount,
    required this.openIncidents,
    required this.avgMttrMinutes,
  });

  factory TeamStats.fromJson(Map<String, dynamic> json) {
    return TeamStats(
      servicesCount: (json['services_count'] as num?)?.toInt() ?? 0,
      documentsCount: (json['documents_count'] as num?)?.toInt() ?? 0,
      openIncidents: (json['open_incidents'] as num?)?.toInt() ?? 0,
      avgMttrMinutes: (json['avg_mttr_minutes'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class TeamMember {
  final String userId;
  final String email;
  final String displayName;
  final String role;
  final bool isCurrentUser;
  final String joinedAt;

  const TeamMember({
    required this.userId,
    required this.email,
    required this.displayName,
    required this.role,
    required this.isCurrentUser,
    required this.joinedAt,
  });

  factory TeamMember.fromJson(Map<String, dynamic> json) {
    return TeamMember(
      userId: json['user_id']?.toString() ?? '',
      email: json['email']?.toString() ?? '',
      displayName: json['display_name']?.toString() ?? '',
      role: json['role']?.toString() ?? 'member',
      isCurrentUser: json['is_current_user'] as bool? ?? false,
      joinedAt: json['joined_at']?.toString() ?? '',
    );
  }
}

class TeamInfo {
  final String teamId;
  final String teamName;
  final String inviteCode;
  final int memberCount;
  final String? leaderEmail;
  final TeamStats stats;

  const TeamInfo({
    required this.teamId,
    required this.teamName,
    required this.inviteCode,
    this.memberCount = 1,
    this.leaderEmail,
    required this.stats,
  });

  factory TeamInfo.fromJson(Map<String, dynamic> json) {
    return TeamInfo(
      teamId: json['team_id']?.toString() ?? '',
      teamName: json['team_name']?.toString() ?? '',
      inviteCode: json['invite_code']?.toString() ?? '',
      memberCount: (json['member_count'] as num?)?.toInt() ?? 1,
      leaderEmail: json['leader_email']?.toString(),
      stats: TeamStats.fromJson(
        (json['stats'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }
}

class ServiceModel {
  final String id;
  final String name;
  final String stack;
  final int slaMinutes;
  final String ownerEmail;

  const ServiceModel({
    required this.id,
    required this.name,
    required this.stack,
    required this.slaMinutes,
    required this.ownerEmail,
  });

  factory ServiceModel.fromJson(Map<String, dynamic> json) {
    return ServiceModel(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      stack: json['stack']?.toString() ?? '',
      slaMinutes: (json['sla_minutes'] as num?)?.toInt() ?? 30,
      ownerEmail: json['owner_email']?.toString() ?? '',
    );
  }
}

class Citation {
  final String sourceFile;
  final String sectionTitle;
  final double similarity;

  const Citation({
    required this.sourceFile,
    required this.sectionTitle,
    required this.similarity,
  });

  factory Citation.fromJson(Map<String, dynamic> json) {
    return Citation(
      sourceFile: json['source_file']?.toString() ?? '',
      sectionTitle: json['section_title']?.toString() ?? '',
      similarity: (json['similarity'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class MitigationStep {
  final int stepNumber;
  final String action;
  final String command;
  final Citation? citation;

  const MitigationStep({
    required this.stepNumber,
    required this.action,
    required this.command,
    this.citation,
  });

  factory MitigationStep.fromJson(Map<String, dynamic> json) {
    return MitigationStep(
      stepNumber: (json['step_number'] as num?)?.toInt() ?? 1,
      action: json['action']?.toString() ?? '',
      command: json['command']?.toString() ?? '',
      citation: json['citation'] is Map<String, dynamic>
          ? Citation.fromJson(json['citation'] as Map<String, dynamic>)
          : null,
    );
  }
}

class PastIncidentMatch {
  final String incidentId;
  final String title;
  final String resolutionSummary;

  const PastIncidentMatch({
    required this.incidentId,
    required this.title,
    required this.resolutionSummary,
  });

  factory PastIncidentMatch.fromJson(Map<String, dynamic> json) {
    return PastIncidentMatch(
      incidentId: json['incident_id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      resolutionSummary: json['resolution_summary']?.toString() ?? '',
    );
  }
}

class MitigationPlan {
  final bool runbookFound;
  final String summary;
  final List<MitigationStep> steps;
  final List<PastIncidentMatch> pastIncidentMatches;

  const MitigationPlan({
    required this.runbookFound,
    required this.summary,
    required this.steps,
    required this.pastIncidentMatches,
  });

  factory MitigationPlan.fromJson(Map<String, dynamic> json) {
    final rawSteps = (json['steps'] as List<dynamic>?) ?? const [];
    final rawMatches =
        (json['past_incident_matches'] as List<dynamic>?) ?? const [];
    return MitigationPlan(
      runbookFound: json['runbook_found'] as bool? ?? false,
      summary: json['summary']?.toString() ?? '',
      steps: rawSteps
          .whereType<Map<String, dynamic>>()
          .map(MitigationStep.fromJson)
          .toList(),
      pastIncidentMatches: rawMatches
          .whereType<Map<String, dynamic>>()
          .map(PastIncidentMatch.fromJson)
          .toList(),
    );
  }
}

class IncidentEvent {
  final String id;
  final String incidentId;
  final String authorEmail;
  final String note;
  final String createdAt;

  const IncidentEvent({
    required this.id,
    required this.incidentId,
    required this.authorEmail,
    required this.note,
    required this.createdAt,
  });

  factory IncidentEvent.fromJson(Map<String, dynamic> json) {
    return IncidentEvent(
      id: json['id']?.toString() ?? '',
      incidentId: json['incident_id']?.toString() ?? '',
      authorEmail: json['author_email']?.toString() ?? '',
      note: json['note']?.toString() ?? '',
      createdAt: json['created_at']?.toString() ?? '',
    );
  }
}

class IncidentSummary {
  final String id;
  final String title;
  final String serviceName;
  final String severity;
  final String status;
  final String detectedAt;
  final String? resolvedAt;
  final double? mttrMinutes;
  final bool? slaBreached;

  bool get isOpen => status.toUpperCase() == 'OPEN';

  const IncidentSummary({
    required this.id,
    required this.title,
    required this.serviceName,
    required this.severity,
    required this.status,
    required this.detectedAt,
    this.resolvedAt,
    this.mttrMinutes,
    this.slaBreached,
  });

  factory IncidentSummary.fromJson(Map<String, dynamic> json) {
    return IncidentSummary(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      serviceName: json['service_name']?.toString() ?? 'general',
      severity: json['severity']?.toString() ?? 'SEV-2',
      status: json['status']?.toString() ?? 'OPEN',
      detectedAt: json['detected_at']?.toString() ?? '',
      resolvedAt: json['resolved_at']?.toString(),
      mttrMinutes: (json['mttr_minutes'] as num?)?.toDouble(),
      slaBreached: json['sla_breached'] as bool?,
    );
  }
}

class IncidentDetail {
  final String id;
  final String? serviceId;
  final String hypothesis;
  final String title;
  final String serviceName;
  final String severity;
  final String status;
  final String errorSignature;
  final String rawLog;
  final MitigationPlan mitigation;
  final String? postmortemMd;
  final double? mttrMinutes;
  final bool? slaBreached;
  final String detectedAt;
  final String? resolvedAt;
  final List<IncidentEvent> events;

  bool get isOpen => status.toUpperCase() == 'OPEN';

  const IncidentDetail({
    required this.id,
    this.serviceId,
    this.hypothesis = '',
    required this.title,
    required this.serviceName,
    required this.severity,
    required this.status,
    required this.errorSignature,
    required this.rawLog,
    required this.mitigation,
    this.postmortemMd,
    this.mttrMinutes,
    this.slaBreached,
    required this.detectedAt,
    this.resolvedAt,
    required this.events,
  });

  IncidentDetail withEvent(IncidentEvent event) => IncidentDetail(
        id: id,
        serviceId: serviceId,
        hypothesis: hypothesis,
        title: title,
        serviceName: serviceName,
        severity: severity,
        status: status,
        errorSignature: errorSignature,
        rawLog: rawLog,
        mitigation: mitigation,
        postmortemMd: postmortemMd,
        mttrMinutes: mttrMinutes,
        slaBreached: slaBreached,
        detectedAt: detectedAt,
        resolvedAt: resolvedAt,
        events: [...events, event],
      );

  factory IncidentDetail.fromJson(Map<String, dynamic> json) {
    final rawEvents = (json['events'] as List<dynamic>?) ?? const [];
    final mitJson = (json['mitigation_json'] as Map<String, dynamic>?) ??
        (json['mitigation'] as Map<String, dynamic>?) ??
        const {};
    final triage = json['triage_json'];
    return IncidentDetail(
      id: json['id']?.toString() ?? '',
      serviceId: json['service_id']?.toString(),
      hypothesis: triage is Map<String, dynamic> ? triage['root_cause_hypothesis']?.toString() ?? '' : '',
      title: json['title']?.toString() ?? '',
      serviceName: json['service_name']?.toString() ?? 'general',
      severity: json['severity']?.toString() ?? 'SEV-2',
      status: json['status']?.toString() ?? 'OPEN',
      errorSignature: json['error_signature']?.toString() ?? '',
      rawLog: json['raw_log']?.toString() ?? '',
      mitigation: MitigationPlan.fromJson(mitJson),
      postmortemMd: json['postmortem_md']?.toString(),
      mttrMinutes: (json['mttr_minutes'] as num?)?.toDouble(),
      slaBreached: json['sla_breached'] as bool?,
      detectedAt: json['detected_at']?.toString() ?? '',
      resolvedAt: json['resolved_at']?.toString(),
      events: rawEvents
          .whereType<Map<String, dynamic>>()
          .map(IncidentEvent.fromJson)
          .toList(),
    );
  }
}

class DocumentItem {
  final String id;
  final String? serviceId;
  final String fileName;
  final String docType;
  final int chunkCount;
  final String uploadedAt;

  const DocumentItem({
    required this.id,
    this.serviceId,
    required this.fileName,
    required this.docType,
    required this.chunkCount,
    required this.uploadedAt,
  });

  factory DocumentItem.fromJson(Map<String, dynamic> json) {
    return DocumentItem(
      id: json['id']?.toString() ?? '',
      serviceId: json['service_id']?.toString(),
      fileName: json['file_name']?.toString() ?? '',
      docType: json['doc_type']?.toString() ?? 'runbook',
      chunkCount: (json['chunk_count'] as num?)?.toInt() ?? 0,
      uploadedAt: json['uploaded_at']?.toString() ?? '',
    );
  }
}

class DocumentChunk {
  final String sectionTitle;
  final String content;

  const DocumentChunk({required this.sectionTitle, required this.content});

  factory DocumentChunk.fromJson(Map<String, dynamic> json) {
    // Sections are stored with a "Service | Doc | Section" line on top, which readers do not need
    final content = json['content']?.toString() ?? '';
    return DocumentChunk(
      sectionTitle: json['section_title']?.toString() ?? '',
      content: content.replaceFirst(RegExp(r'^Service:.*\| Section:.*\n+'), ''),
    );
  }
}

class TriageResponse {
  final IncidentSummary incident;
  final MitigationPlan mitigation;

  const TriageResponse({
    required this.incident,
    required this.mitigation,
  });

  factory TriageResponse.fromJson(Map<String, dynamic> json) {
    return TriageResponse(
      incident: IncidentSummary.fromJson(
        (json['incident'] as Map<String, dynamic>?) ?? const {},
      ),
      mitigation: MitigationPlan.fromJson(
        (json['mitigation'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }
}

class ResolveResponse {
  final String incidentId;
  final String status;
  final double mttrMinutes;
  final bool slaBreached;
  final String postmortemMd;
  final int indexedChunks;

  const ResolveResponse({
    required this.incidentId,
    required this.status,
    required this.mttrMinutes,
    required this.slaBreached,
    required this.postmortemMd,
    required this.indexedChunks,
  });

  factory ResolveResponse.fromJson(Map<String, dynamic> json) {
    return ResolveResponse(
      incidentId: json['incident_id']?.toString() ?? '',
      status: json['status']?.toString() ?? 'RESOLVED',
      mttrMinutes: (json['mttr_minutes'] as num?)?.toDouble() ?? 0.0,
      slaBreached: json['sla_breached'] as bool? ?? false,
      postmortemMd: json['postmortem_md']?.toString() ?? '',
      indexedChunks: (json['indexed_chunks'] as num?)?.toInt() ?? 0,
    );
  }
}
