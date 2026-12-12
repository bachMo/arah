from app.core.text import strip_html
from app.sources.fulltext import extract_article_text, looks_truncated

PAGE = """
<html><body>
<header><nav><a href="/">Accueil</a></nav></header>
<main>
  <article class="post">
    <h1 class="entry-title">ITF Young Researcher Award 2027</h1>
    <div class="entry-content">
      <p><strong>Deadline:</strong> March 1, 2027</p>
      <p>Applications for the International Transport Forum&#8217;s Young Researcher Award 2027 are now open.
      The award aims to highlight the importance of transport research for sound policy.</p>
      <h3>Eligibility</h3>
      <ul><li>Be under 35 years old</li><li>Submit an original paper</li></ul>
      <p>The&nbsp;ITF 2027 Young Researcher Award&nbsp;will be presented at the annual summit in Leipzig.</p>
      <div class="sharedaddy"><p>Share this on Facebook</p></div>
      <script>var x = 1;</script>
    </div>
    <div class="jp-relatedposts"><p>Related: another opportunity</p></div>
  </article>
</main>
<footer><p>© Opportunity Desk</p></footer>
</body></html>
"""


def test_strip_html_decodes_entities_without_tags():
    assert strip_html("Forum&#8217;s The&#160;ITF") == "Forum’s The ITF"
    assert strip_html("Forum&amp;#8217;s") == "Forum’s"


def test_looks_truncated():
    assert looks_truncated("Le texte s'arrête ici [...]")
    assert looks_truncated("Le texte s'arrête ici […]")
    assert not looks_truncated("Un texte complet. " * 50)


def test_extract_article_text_keeps_body_and_drops_noise():
    text = extract_article_text(PAGE)
    assert text.startswith("Deadline: March 1, 2027")
    assert "Forum’s Young Researcher" in text
    assert "• Be under 35 years old" in text
    assert "presented at the annual summit in Leipzig" in text
    assert "Share this" not in text
    assert "Related" not in text
    assert "Accueil" not in text
    assert "var x" not in text
    assert "&#" not in text


def test_extract_article_text_ignores_pages_without_content():
    assert extract_article_text("<html><body><p>Trop court</p></body></html>") == ""
