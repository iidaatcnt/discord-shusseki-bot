require('dotenv').config();
const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, Events, EmbedBuilder } = require('discord.js');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// 二重起動を防止するためのロックファイルの設定
const lockFile = path.join(__dirname, 'bot.lock');

if (fs.existsSync(lockFile)) {
    try {
        const pid = parseInt(fs.readFileSync(lockFile, 'utf8'));
        // プロセスが存在するか確認（シグナル0を送信）
        process.kill(pid, 0);
        console.log(`⚠️ ボットは既に別のプロセス（PID: ${pid}）で起動しています。`);
        console.log('二重起動を防ぐため、このプロセスを終了します。');
        process.exit(0);
    } catch (e) {
        // プロセスが存在しない場合は古いロックファイルを削除
        try { fs.unlinkSync(lockFile); } catch (err) {}
    }
}

// 現在のプロセスIDをロックファイルに書き込む
fs.writeFileSync(lockFile, process.pid.toString());

// 終了時にロックファイルを削除するクリーンアップ処理
const cleanup = () => {
    if (fs.existsSync(lockFile)) {
        try { fs.unlinkSync(lockFile); } catch (e) {}
    }
};

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(); });
process.on('SIGTERM', () => { cleanup(); process.exit(); });
process.on('uncaughtException', (err) => {
    console.error('予期せぬエラーが発生しました:', err);
    cleanup();
    process.exit(1);
});

// Supabaseクライアントの初期化
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
    ],
});

client.once(Events.ClientReady, c => {
    console.log(`Ready! Logged in as ${c.user.tag}`);
    console.log('ボットが起動しました。サーバーで !setup を入力して出席ボタンを表示させてください。');
});

client.on(Events.MessageCreate, async message => {
    if (message.author.bot) return;

    if (message.content === '!setup') {
        // 既存のセットアップメッセージを探して削除（二重表示を防止）
        try {
            const fetchedMessages = await message.channel.messages.fetch({ limit: 50 });
            const oldSetupMessages = fetchedMessages.filter(m => 
                m.author.id === client.user.id && 
                m.embeds.length > 0 && 
                m.embeds[0].title === '🏠 プログラミング教室 出席管理'
            );

            for (const oldMsg of oldSetupMessages.values()) {
                await oldMsg.delete().catch(() => {});
            }
        } catch (err) {
            console.error('古いメッセージの削除中にエラーが発生しました:', err);
        }

        const embed = new EmbedBuilder()
            .setTitle('🏠 プログラミング教室 出席管理')
            .setDescription('レッスンに来たら下のボタンを押してね！\nキミの頑張りを記録するよ！')
            .setColor('#0099ff')
            .setTimestamp();

        const row = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('attendance_btn')
                    .setLabel('📥 出席を記録する')
                    .setStyle(ButtonStyle.Primary),
            );

        await message.channel.send({
            embeds: [embed],
            components: [row],
        });
    }
});

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton()) return;

    if (interaction.customId === 'attendance_btn') {
        const userId = interaction.user.id;
        const userName = interaction.user.username;
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD 形式

        try {
            // 1. 本日の出席があるか確認
            const { data: existing, error: fetchError } = await supabase
                .from('attendance')
                .select('id')
                .eq('user_id', userId)
                .eq('attendance_date', dateStr);

            if (fetchError) throw fetchError;

            if (existing && existing.length > 0) {
                return interaction.reply({
                    content: '今日はすでに出席済みだよ！また次のレッスンも頑張ろう！',
                    ephemeral: true
                });
            }

            // 2. 出席を記録
            const { error: insertError } = await supabase
                .from('attendance')
                .insert([
                    { user_id: userId, user_name: userName, attendance_date: dateStr }
                ]);

            if (insertError) throw insertError;

            // 3. 今月の集計を取得
            const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
            const { count, error: countError } = await supabase
                .from('attendance')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', userId)
                .gte('attendance_date', firstDayOfMonth);

            if (countError) throw countError;

            // 4. 通算の集計を取得
            const { count: totalCount, error: totalError } = await supabase
                .from('attendance')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', userId);

            if (totalError) throw totalError;

            // 5. 成功メッセージを送信
            const embed = new EmbedBuilder()
                .setTitle('🎉 出席を記録しました！')
                .setDescription(`**${userName}** くん、今日も来てくれてありがとう！`)
                .addFields(
                    { name: '🔥 今月の出席', value: `**${count}回**`, inline: true },
                    { name: '🏆 通算の出席', value: `**${totalCount}回**`, inline: true }
                )
                .setColor('#2ECC71')
                .setTimestamp();

            await interaction.reply({
                embeds: [embed],
                ephemeral: false
            });

        } catch (error) {
            console.error('Database Error:', error);
            await interaction.reply({
                content: 'ごめんね、エラーが起きちゃった。先生に教えてね！',
                ephemeral: true
            });
        }
    }
});

client.login(process.env.DISCORD_TOKEN);
