"""The Filipino library stays in step with the English one."""
from siklo_knowledge import articles, filipino


def translated():
    return filipino.parse(filipino.SOURCE.read_text(encoding="utf-8"))


def test_every_topic_is_there_and_passes_the_rules():
    assert filipino.problems(articles.read_all(), translated()) == []


def test_a_missing_topic_or_number_is_caught():
    library = articles.read_all()
    fil = translated()
    del fil["cramps"]
    fever = fil["fever"]
    fil["fever"] = filipino.Translation(fever.title, fever.body.replace("38", "mataas"))
    found = filipino.problems(library, fil)
    assert any(p.startswith("cramps: not in") for p in found)
    assert any(p.startswith("fever:") and "38" in p for p in found)


def test_a_dose_is_rejected():
    library = articles.read_all()
    fil = translated()
    fil["cramps"] = filipino.Translation("Cramps", fil["cramps"].body + " Uminom ng 500 mg.")
    assert "cramps: names a dose" in filipino.problems(library, fil)
