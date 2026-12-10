from django.db import migrations, models


class Migration(migrations.Migration):
    """Give each class its own subject coefficient.

    The column starts empty, so every class keeps the coefficient it has today
    (the subject's) until someone changes it for that class.
    """

    dependencies = [
        ('grades', '0015_report_card_issue'),
    ]

    operations = [
        migrations.AddField(
            model_name='classsubject',
            name='coefficient',
            field=models.DecimalField(
                blank=True,
                decimal_places=2,
                help_text="This class's coefficient for the subject. Empty means the subject's own coefficient.",
                max_digits=5,
                null=True,
            ),
        ),
    ]
