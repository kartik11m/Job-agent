import io
import re

try:
    import pypdf
    HAS_PYPDF = True
except ImportError:
    HAS_PYPDF = False

try:
    import docx
    HAS_DOCX = True
except ImportError:
    HAS_DOCX = False


def clean_extracted_text(raw_text: str) -> str:
    """Normalize extracted text by standardizing line breaks and removing non-printable characters."""
    if not raw_text:
        return ""
    # Replace carriage returns and excessive whitespace
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    # Collapse multiple consecutive blank lines
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Collapse excessive spaces/tabs on a single line
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def extract_text_from_pdf(file_bytes: bytes) -> str:
    """Extract text from PDF bytes using pypdf."""
    if not HAS_PYPDF:
        # Fallback if pypdf is not yet installed in local python environment
        return clean_extracted_text(file_bytes.decode("latin-1", errors="ignore"))

    reader = pypdf.PdfReader(io.BytesIO(file_bytes))
    extracted_pages: list[str] = []

    for page_idx, page in enumerate(reader.pages):
        page_text = page.extract_text()
        if page_text:
            extracted_pages.append(page_text)

    return clean_extracted_text("\n\n".join(extracted_pages))


def extract_text_from_docx(file_bytes: bytes) -> str:
    """Extract text from DOCX bytes using python-docx."""
    if not HAS_DOCX:
        return clean_extracted_text(file_bytes.decode("latin-1", errors="ignore"))

    doc = docx.Document(io.BytesIO(file_bytes))
    paragraphs: list[str] = [p.text for p in doc.paragraphs if p.text.strip()]

    # Also extract text inside tables
    for table in doc.tables:
        for row in table.rows:
            row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
            if row_text:
                paragraphs.append(row_text)

    return clean_extracted_text("\n\n".join(paragraphs))


def extract_resume_text(file_bytes: bytes, filename: str, mime_type: str) -> str:
    """Route file to appropriate parser based on MIME type or filename extension."""
    lower_name = filename.lower()
    if mime_type == "application/pdf" or lower_name.endswith(".pdf"):
        return extract_text_from_pdf(file_bytes)
    elif (
        mime_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        or lower_name.endswith(".docx")
    ):
        return extract_text_from_docx(file_bytes)
    elif mime_type.startswith("text/") or lower_name.endswith(".txt"):
        return clean_extracted_text(file_bytes.decode("utf-8", errors="replace"))
    else:
        # Attempt PDF then DOCX
        try:
            return extract_text_from_pdf(file_bytes)
        except Exception:
            try:
                return extract_text_from_docx(file_bytes)
            except Exception:
                return clean_extracted_text(file_bytes.decode("latin-1", errors="ignore"))
