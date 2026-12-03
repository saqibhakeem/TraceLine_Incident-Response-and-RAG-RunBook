from dataclasses import dataclass
import re
from typing import List, Optional, Tuple
import pymupdf


@dataclass
class DocumentChunk:
    section_title: str
    content: str
    embed_text: str
    page_number: Optional[int] = None


def _split_into_sections(text: str, default_title: str = "General") -> List[Tuple[str, str]]:
    heading_pattern = re.compile(r"^(#{1,6})\s+(.+)$", re.MULTILINE)
    matches = list(heading_pattern.finditer(text))

    if not matches:
        return [(default_title, text)]

    sections: List[Tuple[str, str]] = []
    first_start = matches[0].start()
    if first_start > 0:
        preamble = text[:first_start].strip()
        if preamble:
            sections.append((default_title, preamble))

    for i, match in enumerate(matches):
        title = match.group(2).strip()
        start = match.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        content = text[start:end].strip()
        if content:
            sections.append((title, content))

    return sections if sections else [(default_title, text)]


def _tokenize_blocks(text: str) -> List[Tuple[bool, str]]:
    blocks: List[Tuple[bool, str]] = []
    lines = text.splitlines(keepends=True)
    in_code = False
    current_code: List[str] = []
    current_prose: List[str] = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("```"):
            if not in_code:
                if current_prose:
                    prose_text = "".join(current_prose).strip()
                    if prose_text:
                        blocks.append((False, prose_text))
                    current_prose = []
                in_code = True
                current_code.append(line)
            else:
                current_code.append(line)
                code_text = "".join(current_code).strip()
                if code_text:
                    blocks.append((True, code_text))
                current_code = []
                in_code = False
        elif in_code:
            current_code.append(line)
        else:
            if stripped == "":
                if current_prose:
                    prose_text = "".join(current_prose).strip()
                    if prose_text:
                        blocks.append((False, prose_text))
                    current_prose = []
            else:
                current_prose.append(line)

    if in_code and current_code:
        blocks.append((True, "".join(current_code).strip()))
    elif current_prose:
        prose_text = "".join(current_prose).strip()
        if prose_text:
            blocks.append((False, prose_text))

    return blocks


def _chunk_section(
    section_title: str,
    section_text: str,
    filename: str,
    service_name: str,
    page_number: Optional[int] = None,
) -> List[DocumentChunk]:
    blocks = _tokenize_blocks(section_text)
    if not blocks:
        return []

    chunks: List[DocumentChunk] = []
    current_parts: List[str] = []
    current_len = 0
    last_prose_overlap = ""

    def flush_chunk():
        nonlocal current_parts, current_len, last_prose_overlap
        if not current_parts:
            return
        combined = "\n\n".join(current_parts).strip()
        if combined:
            embed_text = f"Service: {service_name} | Doc: {filename} | Section: {section_title}\n\n{combined}"
            chunks.append(
                DocumentChunk(
                    section_title=section_title,
                    content=combined,
                    embed_text=embed_text,
                    page_number=page_number,
                )
            )
        current_parts = []
        current_len = 0

    for is_code, block in blocks:
        if is_code:
            # Code block: keep intact up to 1800 chars
            if current_parts and (current_len + len(block) > 900):
                flush_chunk()

            if not current_parts:
                current_parts.append(block)
                current_len += len(block)
                if current_len >= 900:
                    flush_chunk()
            else:
                current_parts.append(block)
                current_len += len(block)
                flush_chunk()
            last_prose_overlap = ""
        else:
            # Prose block
            if len(block) > 900:
                if current_parts:
                    flush_chunk()
                # Split large prose block into 600-900 chars with ~100 char overlap
                start = 0
                while start < len(block):
                    end = min(start + 850, len(block))
                    if end < len(block):
                        space_idx = block.rfind(" ", start + 600, end)
                        if space_idx > start:
                            end = space_idx
                    sub = block[start:end].strip()
                    if sub:
                        embed_text = f"Service: {service_name} | Doc: {filename} | Section: {section_title}\n\n{sub}"
                        chunks.append(
                            DocumentChunk(
                                section_title=section_title,
                                content=sub,
                                embed_text=embed_text,
                                page_number=page_number,
                            )
                        )
                    if end >= len(block):
                        break
                    start = max(end - 100, start + 1)
                last_prose_overlap = ""
                continue

            if current_parts and (current_len + len(block) > 900):
                overlap = last_prose_overlap[-100:] if last_prose_overlap else ""
                flush_chunk()
                if overlap:
                    current_parts.append(overlap)
                    current_len += len(overlap)

            current_parts.append(block)
            current_len += len(block)
            last_prose_overlap = block

            if current_len >= 900:
                flush_chunk()

    flush_chunk()
    return chunks


def _chunk_text_or_markdown(
    text: str,
    filename: str,
    service_name: str,
    default_title: str = "General",
    page_num: Optional[int] = None,
) -> List[DocumentChunk]:
    sections = _split_into_sections(text, default_title=default_title)
    all_chunks: List[DocumentChunk] = []

    for section_title, section_text in sections:
        section_chunks = _chunk_section(
            section_title=section_title,
            section_text=section_text,
            filename=filename,
            service_name=service_name,
            page_number=page_num,
        )
        all_chunks.extend(section_chunks)

    return all_chunks


def _chunk_pdf(
    file_bytes: bytes,
    filename: str,
    service_name: str,
) -> List[DocumentChunk]:
    doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    chunks: List[DocumentChunk] = []

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        page_num = page_idx + 1
        page_text = page.get_text()
        if not page_text or not page_text.strip():
            continue

        page_chunks = _chunk_text_or_markdown(
            text=page_text,
            filename=filename,
            service_name=service_name,
            default_title=f"Page {page_num}",
            page_num=page_num,
        )
        chunks.extend(page_chunks)

    return chunks


def chunk_document(
    file_bytes: bytes,
    filename: str,
    service_name: str = "general",
) -> List[DocumentChunk]:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext == "pdf":
        return _chunk_pdf(file_bytes, filename, service_name)

    text = file_bytes.decode("utf-8", errors="replace")
    return _chunk_text_or_markdown(text, filename, service_name)
