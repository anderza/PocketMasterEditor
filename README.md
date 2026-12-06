# Pocket Master Editor

Редактор пресетов **Sonicake Pocket Master (QME‑10)** для Windows x64. Работает с подключённым процессором по USB MIDI или Bluetooth LE MIDI.

**[Скачать установщик 1.0.1 для Windows x64](https://github.com/anderza/PocketMasterEditor/releases/download/v1.0.1/Pocket-Master-Editor-Setup-1.0.1-x64.exe)** · [Релизы](https://github.com/anderza/PocketMasterEditor/releases)

## Возможности

- Читает пресеты с процессора, редактирует цепочку эффектов и параметры, записывает пресеты и работает с файлами `.prst`.
- Загружает совместимые профили **NAM / CLO** и кабинетные импульсы **IR / WAV**.
- Команда **«Выбрать в AMP»** в разделе **NAM** назначает загруженный профиль активному пресету. В AMP доступны **Gain, Vol, Bass, Middle и Treble**.
- В версии 1.0.1 обновлена обработка Bluetooth-пакетов и исправлен выбор пользовательского профиля в режиме Clone.

## Подключение

1. Установите приложение и откройте его. Для окна редактора требуется Chrome или Edge.
2. Подключите процессор кабелем передачи данных, нажмите **USB** и разрешите MIDI-доступ. Для беспроводного подключения включите Bluetooth на процессоре, нажмите **Bluetooth** и выберите Pocket Master в списке.
3. Откройте нужный пресет. После редактирования сохраните его в память процессора.

## Работа с исходниками

| Раздел | Содержимое |
| --- | --- |
| [app](app) | Загрузчик Windows на Go, интерфейс, обмен по USB MIDI и Bluetooth |
| [nam-dsp](nam-dsp) | Конвертер NAM в формат CLO и исходники веб-воркера |
| [setup.nsi](setup.nsi) | Сборка установщика NSIS |
| [SOURCE-README.txt](SOURCE-README.txt) | Инструкция по сборке и сведения о сторонних компонентах |

Во вкладке [Actions](https://github.com/anderza/PocketMasterEditor/actions) можно запустить **Build Windows → Run workflow**. Готовый установщик появится в артефактах запуска. Сборка также запускается при push и pull request, затрагивающих исходники.

Проект распространяется по [GPL‑3.0](LICENSE). Лицензии сторонних компонентов сохранены в [app/web/vendor](app/web/vendor).
