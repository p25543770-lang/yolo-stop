# Атрибуция

В качестве дизайн-руководства для интерфейса MicTune использован [`unslop`](https://github.com/heydamir/unslop), созданный Damir Sokolovsky.

Лицензия: [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/). При копировании или адаптации руководства сохраняйте указание автора, ссылку на оригинал и лицензию.

## VB-CABLE

VB-CABLE — драйвер виртуального аудиокабеля [V.Burel / VB-Audio Software](https://vb-audio.com/Cable/). MicTune не распространяет и не модифицирует драйвер: при нажатии «Создать виртуальный канал» приложение скачивает официальный архив `VBCABLE_Driver_Pack45.zip` с сервера VB-Audio, проверяет его SHA-256 и запускает штатный установщик с подтверждением пользователя. VB-CABLE является бесплатным для личного использования; права на название и драйвер принадлежат VB-Audio.

## BlackHole

BlackHole — виртуальный аудиодрайвер для macOS проекта [Existential Audio](https://existential.audio/blackhole/). Установка выполняется через Homebrew (`brew install --cask blackhole-2ch`) по требованию пользователя.
